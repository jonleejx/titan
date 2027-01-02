// Match recordings for staff (titantf/titan#259): moderators and up, the
// filters, the servers of a limited grant, and a short link per download
// that the staff log names.
import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import type { CursorPage } from "@hype/contracts/pagination";
import type { ServerDemoRow } from "@hype/contracts/server-demos";
import {
	GameServerModel,
	RoleGrantModel,
	ServerDemoModel,
	ServerLogModel,
} from "@hype/db";

import { memoryBlobs } from "../../../services/servers/demos/testing";
import type { SessionUser } from "../../../testing/session-users";
import { errorCode } from "../../../testing/test-client";
import { loadParityAdminSuite } from "../../admin/parity-admin.fixtures";

const { call, makeUser, staff } = await loadParityAdminSuite();
const { setDemoStore } = await import("../../../services/servers/demos/demos");

const BASE = "/api/servers/admin/demos";

let serverId = "";
let otherId = "";
let blobs = memoryBlobs();

const list = (user: SessionUser, query = "") =>
	call("GET", `${BASE}${query}`, { user });
const pageOf = async (res: Response) =>
	(await res.json()) as CursorPage<ServerDemoRow>;
const filesOf = async (res: Response) =>
	(await pageOf(res)).items.map((row) => row.file);

async function demo(server: string, file: string, startedAt: string) {
	const start = new Date(startedAt);
	const doc = await ServerDemoModel.create({
		endedAt: new Date(start.getTime() + 1_800_000),
		file,
		map: "pl_upward",
		serverId: server,
		sizeBytes: 5000,
		startedAt: start,
		uploadedAt: new Date(),
	});
	blobs.files.set(`${server}/${file}`, 5000);
	return String(doc._id);
}

beforeEach(async () => {
	await Promise.all([
		GameServerModel.deleteMany({}),
		RoleGrantModel.deleteMany({}),
		ServerDemoModel.deleteMany({}),
		ServerLogModel.deleteMany({}),
	]);
	const [mine, other] = await GameServerModel.create([
		{ address: "203.0.113.1:27015", alias: "titan.tf SG 1", legacyId: 961 },
		{ address: "203.0.113.2:27015", legacyId: 962 },
	]);
	serverId = String(mine?._id);
	otherId = String(other?._id);
	blobs = memoryBlobs();
	setDemoStore(blobs.store);
});

afterAll(() => {
	setDemoStore(undefined);
});

describe("the list", () => {
	test("is for moderators and up", async () => {
		const player = await makeUser("user");
		const id = await demo(serverId, "a.dem", "2027-01-01T10:00:00Z");
		expect((await call("GET", BASE)).status).toBe(401);
		expect((await list(player)).status).toBe(403);
		expect((await list(player, `/${id}/download`)).status).toBe(403);
		expect((await list(staff.mod)).status).toBe(200);
	});

	test("has the stored ones, newest first, with their server", async () => {
		await demo(serverId, "old.dem", "2027-01-01T10:00:00Z");
		await demo(otherId, "new.dem", "2027-01-02T10:00:00Z");
		await ServerDemoModel.create({
			endedAt: new Date(),
			file: "unfinished.dem",
			map: "pl_upward",
			serverId,
			sizeBytes: 1,
			startedAt: new Date(),
		});
		const { items } = await pageOf(await list(staff.mod));
		expect(items.map((row) => row.file)).toEqual(["new.dem", "old.dem"]);
		expect(items[0]?.server?.name).toBe("203.0.113.2:27015");
		expect(items[1]).toMatchObject({
			endedAt: "2027-01-01T10:30:00.000Z",
			map: "pl_upward",
			server: { id: serverId, label: "961", name: "titan.tf SG 1" },
			sizeBytes: 5000,
			startedAt: "2027-01-01T10:00:00.000Z",
		});
	});

	test("goes on where the page ended", async () => {
		await demo(serverId, "a.dem", "2027-01-01T10:00:00Z");
		await demo(serverId, "b.dem", "2027-01-01T10:00:00Z");
		const first = await pageOf(await list(staff.mod, "?limit=1"));
		const second = await pageOf(
			await list(staff.mod, `?limit=1&cursor=${first.nextCursor}`)
		);
		expect([first, second].map((page) => page.items[0]?.file)).toEqual([
			"b.dem",
			"a.dem",
		]);
		expect(second.nextCursor).toBeNull();
	});

	test("filters by server and by day on the viewer's clock", async () => {
		await demo(serverId, "first.dem", "2027-01-01T10:00:00Z");
		// Already Jan 2 in Singapore.
		await demo(serverId, "late.dem", "2027-01-01T20:00:00Z");
		await demo(otherId, "other.dem", "2027-01-03T10:00:00Z");
		expect(await filesOf(await list(staff.mod, `?server=${serverId}`))).toEqual(
			["late.dem", "first.dem"]
		);
		expect(
			await filesOf(
				await list(
					staff.mod,
					"?from=2027-01-02&to=2027-01-02&timezone=Asia/Singapore"
				)
			)
		).toEqual(["late.dem"]);
		expect(
			(await list(staff.mod, "?from=2027-01-03&to=2027-01-01")).status
		).toBe(400);
	});

	test("staff limited to some servers see and open only those", async () => {
		await demo(serverId, "mine.dem", "2027-01-01T10:00:00Z");
		const other = await demo(otherId, "other.dem", "2027-01-02T10:00:00Z");
		const limited = await makeUser("mod", "Limited");
		await RoleGrantModel.create({
			flags: "b",
			nickname: "Limited",
			servers: [serverId],
			steamId: limited.steamId,
		});
		expect(await filesOf(await list(limited))).toEqual(["mine.dem"]);
		expect((await list(limited, `?server=${otherId}`)).status).toBe(403);
		expect((await list(limited, `/${other}/download`)).status).toBe(403);
	});
});

describe("a download", () => {
	test("is a link for five minutes, and the staff log says who", async () => {
		const id = await demo(serverId, "a.dem.zst", "2027-01-01T10:00:00Z");
		const res = await list(staff.mod, `/${id}/download`);
		expect(res.status).toBe(200);
		expect(res.headers.get("cache-control")).toContain("no-store");
		expect(await res.json()).toEqual({
			url: `https://blobs.test/${serverId}/a.dem.zst?name=a.dem.zst&minutes=5`,
		});
		const [line] = await ServerLogModel.find().lean();
		expect(line?.message).toContain(
			"downloaded the match recording a.dem.zst of server #961"
		);
	});

	test("says so when the file or the storage is not there", async () => {
		const id = await demo(serverId, "a.dem", "2027-01-01T10:00:00Z");
		blobs.files.clear();
		expect((await list(staff.mod, `/${id}/download`)).status).toBe(404);
		setDemoStore(null);
		const res = await list(staff.mod, `/${id}/download`);
		expect(res.status).toBe(503);
		expect(await errorCode(res)).toBe("DEMOS_NOT_SET_UP");
		expect(await ServerLogModel.countDocuments()).toBe(0);
	});
});
