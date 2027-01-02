// Recordings a game server sends in (titantf/titan#259): off until the flag
// and the storage are there, one row per server and file however often it
// asks, and "done" only for a file that is really in the storage. And the
// clean-up of old ones.
import {
	afterAll,
	beforeAll,
	beforeEach,
	describe,
	expect,
	test,
} from "bun:test";
import { DEMO_KEEP_DAYS, DEMO_MAX_BYTES } from "@hype/contracts/server-demos";
import { mongoose, ServerDemoModel } from "@hype/db";
import type { DemoCreateResponse } from "@hype/game-contract";

import type { App } from "../../../app";
import {
	resetServerAdmin,
	setupServerAdmin,
} from "../../../services/game/server-admin/testing";
import {
	createSimServer,
	type SimServer,
} from "../../../services/game/testing/sim";
import { memoryBlobs } from "../../../services/servers/demos/testing";
import { errorCode } from "../../../testing/test-client";

const DAY_MS = 86_400_000;
const FILE = "auto-20270102-2010.dem.zst";

let app: App;
let sim: SimServer;
let demos: typeof import("../../../services/servers/demos/demos");
let flags: typeof import("../../../services/core/flags");
let sweep: typeof import("../../../services/servers/demos/sweep");
let blobs = memoryBlobs();

beforeAll(async () => {
	app = await setupServerAdmin();
	await ServerDemoModel.init();
	demos = await import("../../../services/servers/demos/demos");
	flags = await import("../../../services/core/flags");
	sweep = await import("../../../services/servers/demos/sweep");
}, 120_000);

const switchFlag = (on: boolean) =>
	flags.setFlag("serverDemos", on, new mongoose.Types.ObjectId());

beforeEach(async () => {
	await resetServerAdmin();
	blobs = memoryBlobs();
	demos.setDemoStore(blobs.store);
	await switchFlag(true);
	sim = await createSimServer(app);
});

afterAll(() => {
	demos.setDemoStore(undefined);
	flags.clearFlagsCache();
});

const body = (extra: Record<string, unknown> = {}) => ({
	endedAt: 1_798_900_000,
	file: FILE,
	map: "PL_Upward",
	sizeBytes: 5000,
	startedAt: 1_798_898_200,
	...extra,
});
const create = (extra: Record<string, unknown> = {}, server = sim) =>
	server.request("POST", "/demos", body(extra));
const done = (id: string, server = sim) =>
	server.request("POST", `/demos/${id}/done`);

async function created(server = sim) {
	const res = await create({}, server);
	expect(res.status).toBe(200);
	const answer = (await res.json()) as DemoCreateResponse;
	if (!answer.enabled) {
		throw new Error("recordings are off");
	}
	return answer;
}

describe("switched off", () => {
	const expectOff = async (server: SimServer) => {
		const answers = [
			await server.request("GET", "/demos/config"),
			await create({}, server),
			await done(String(new mongoose.Types.ObjectId()), server),
		];
		for (const res of answers) {
			expect(res.status).toBe(200);
			// biome-ignore lint/performance/noAwaitInLoops: three small answers
			expect(await res.json()).toEqual({ enabled: false });
		}
		expect(await ServerDemoModel.countDocuments()).toBe(0);
	};

	test("without the flag", async () => {
		await switchFlag(false);
		await expectOff(sim);
	});

	test("without storage", async () => {
		demos.setDemoStore(null);
		await expectOff(sim);
	});

	test("for a server that is not ours", async () => {
		await expectOff(await createSimServer(app, { trust: "community" }));
	});
});

describe("sending", () => {
	test("needs a server token", async () => {
		const res = await app.request("/api/game/v1/demos/config");
		expect(res.status).toBe(401);
	});

	test("the largest size is told, and held", async () => {
		const res = await sim.request("GET", "/demos/config");
		expect(await res.json()).toEqual({
			enabled: true,
			maxBytes: DEMO_MAX_BYTES,
		});
		const large = await create({ sizeBytes: DEMO_MAX_BYTES + 1 });
		expect(large.status).toBe(413);
		expect(await errorCode(large)).toBe("DEMO_TOO_LARGE");
	});

	test("a file asked for twice is one row with the same id", async () => {
		const first = await created();
		const again = await created();
		expect(again.id).toBe(first.id);
		expect(first).toEqual({
			enabled: true,
			headers: { "x-ms-blob-type": "BlockBlob" },
			id: first.id,
			uploadUrl: `https://blobs.test/${sim.serverId}/${FILE}?put`,
		});
		const rows = await ServerDemoModel.find().lean();
		expect(rows).toHaveLength(1);
		expect(rows[0]).toMatchObject({ map: "pl_upward", uploadedAt: null });
		expect(rows[0]?.startedAt.getTime()).toBe(1_798_898_200_000);
	});

	test("the same name on another server is another recording", async () => {
		const other = await createSimServer(app);
		expect((await created(other)).id).not.toBe((await created()).id);
	});

	test("refuses names that are no demo, and broken bodies", async () => {
		const bad = [
			{ file: "../x.dem" },
			{ file: ".hidden.dem" },
			{ file: "notes.txt" },
			{ file: `${"a".repeat(117)}.dem` },
			{ sizeBytes: 0 },
			{ startedAt: "yesterday" },
			{ map: "" },
		];
		const answers = await Promise.all(bad.map((extra) => create(extra)));
		expect(answers.map((res) => res.status)).toEqual(bad.map(() => 400));
	});
});

describe("done", () => {
	test("is refused until the file is in the storage", async () => {
		const { id } = await created();
		const early = await done(id);
		expect(early.status).toBe(409);
		expect(await errorCode(early)).toBe("DEMO_NOT_UPLOADED");

		blobs.files.set(`${sim.serverId}/${FILE}`, 4321);
		const res = await done(id);
		expect(res.status).toBe(200);
		expect(await res.json()).toEqual({ ok: true });
		const row = await ServerDemoModel.findById(id).lean();
		expect(row?.uploadedAt).toBeInstanceOf(Date);
		expect(row?.sizeBytes).toBe(4321);
	});

	test("may be said again, and the file is not asked for again", async () => {
		const { id } = await created();
		blobs.files.set(`${sim.serverId}/${FILE}`, 4321);
		await done(id);
		expect(await (await done(id)).json()).toEqual({ ok: true });
		expect(await created()).toEqual({ enabled: true, id, uploaded: true });
	});

	test("is 404 for a recording of another server", async () => {
		const { id } = await created();
		const other = await createSimServer(app);
		expect((await done(id, other)).status).toBe(404);
	});
});

describe("the clean-up", () => {
	const now = new Date("2027-03-01T00:00:00.000Z");
	const stored = async (file: string, days: number) => {
		await ServerDemoModel.create({
			createdAt: new Date(now.getTime() - days * DAY_MS),
			endedAt: now,
			file,
			map: "pl_upward",
			serverId: sim.serverId,
			sizeBytes: 1,
			startedAt: now,
		});
		blobs.files.set(`${sim.serverId}/${file}`, 1);
	};
	const left = async () =>
		(await ServerDemoModel.find().lean()).map((row) => row.file);

	test("deletes file and row after the time, also while switched off", async () => {
		await stored("old.dem", DEMO_KEEP_DAYS + 1);
		await stored("new.dem", DEMO_KEEP_DAYS - 1);
		await switchFlag(false);
		expect(await sweep.sweepDemos(now)).toEqual({ dropped: 1, failed: 0 });
		expect(await left()).toEqual(["new.dem"]);
		expect([...blobs.files.keys()]).toEqual([`${sim.serverId}/new.dem`]);
	});

	test("keeps the row of a file it could not delete", async () => {
		await stored("old.dem", DEMO_KEEP_DAYS + 1);
		demos.setDemoStore({
			...blobs.store,
			remove: () => Promise.reject(new Error("storage down")),
		});
		expect(await sweep.sweepDemos(now)).toEqual({ dropped: 0, failed: 1 });
		expect(await left()).toEqual(["old.dem"]);
	});
});
