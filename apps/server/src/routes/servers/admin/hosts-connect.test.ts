// Connecting a game server's machine to Alchemy and disconnecting it
// (titantf/titan#666): off until it is set up, root only, the agent's token in
// one answer and nowhere else, and never a link without a server at Alchemy.
// Alchemy is a fake on this machine.
import {
	afterAll,
	beforeAll,
	beforeEach,
	describe,
	expect,
	test,
} from "bun:test";
import type { HostConnected } from "@hype/contracts/staff-server-connect";
import type { ServerHostList } from "@hype/contracts/staff-server-hosts";
import { serve } from "bun";

import {
	buildApp,
	connect,
	db,
	disconnect,
	errorCode,
	freshData,
	logMessages,
	send,
} from "./maps-commands.testing";

const { GameServerModel, IdempotencyRecordModel } = db;
const admin = buildApp("admin");
const root = buildApp("root");

const ADOPT_KEY = "fake-adopt-key-123";
const LIVE_KEY = "fake-live-key-456";
const AGENT_TOKEN = "fake-agent-token-789";
const OWNER = "a".repeat(24);
const MADE = "b".repeat(24);
const INPUT = {
	fileOwner: "1001:1001",
	ipv4: "203.0.113.7",
	name: "Titan SG 1",
	place: "southeastasia",
	unit: "tf2.service",
};

interface Seen {
	auth: string | null;
	body: string;
	call: string;
}
const seen: Seen[] = [];
/** Ids Alchemy knows, and those the adopting key may detach. */
const known = new Set<string>();
const adopted = new Set<string>();
let addressTaken = false;
let onAdopt: () => Promise<unknown> = () => Promise.resolve();

const refuse = (status: number, code: string) =>
	Response.json({ error: { code, message: code } }, { status });

const DETACH_RE = /^\/api\/admin\/servers\/([a-f0-9]{24})\/detach$/;
const READ_RE = /^\/api\/servers\/([a-f0-9]{24})$/;

const panel = serve({
	async fetch(req) {
		const { pathname } = new URL(req.url);
		seen.push({
			auth: req.headers.get("authorization"),
			body: await req.text(),
			call: `${req.method} ${pathname}`,
		});
		if (pathname === "/api/admin/servers/adopt") {
			if (addressTaken) {
				return refuse(409, "address_in_use");
			}
			await onAdopt();
			known.add(MADE);
			adopted.add(MADE);
			return Response.json(
				{ agentToken: AGENT_TOKEN, serverId: MADE },
				{ status: 201 }
			);
		}
		const detached = DETACH_RE.exec(pathname)?.[1];
		if (detached) {
			if (!adopted.delete(detached)) {
				return refuse(404, "not_found");
			}
			known.delete(detached);
			return Response.json({ detached: true, serverId: detached });
		}
		const read = READ_RE.exec(pathname)?.[1];
		return read && known.has(read)
			? Response.json({ id: read })
			: refuse(404, "not_found");
	},
	hostname: "127.0.0.1",
	port: 0,
});

const SETTINGS: Record<string, string> = {
	ALCHEMY_ADOPT_API_KEY: ADOPT_KEY,
	ALCHEMY_ADOPT_OWNER_ID: OWNER,
	ALCHEMY_API_KEY: LIVE_KEY,
	ALCHEMY_API_URL: `http://127.0.0.1:${panel.port}`,
	ALCHEMY_WRITES: "on",
};
const before = new Map(
	Object.keys(SETTINGS).map((name) => [name, process.env[name]])
);

let serverId = "";
const path = () => `/admin/hosts/${serverId}/connection`;
const alchemyIdOf = async () =>
	(await GameServerModel.findById(serverId).lean())?.alchemyId;
const linkOf = async () => {
	const res = await send(root, "GET", "/admin/hosts");
	return ((await res.json()) as ServerHostList).items[0]?.link;
};

beforeAll(connect, 60_000);
beforeEach(async () => {
	await freshData();
	Object.assign(process.env, SETTINGS);
	serverId = String(
		(
			await GameServerModel.create({
				address: "203.0.113.7:27016",
				alias: "titan.tf SG 1",
				region: "SEA",
			})
		)._id
	);
	seen.length = 0;
	known.clear();
	adopted.clear();
	addressTaken = false;
	onAdopt = () => Promise.resolve();
});
afterAll(async () => {
	for (const [name, value] of before) {
		if (value === undefined) {
			delete process.env[name];
		} else {
			process.env[name] = value;
		}
	}
	panel.stop(true);
	await disconnect();
});

describe("connect", () => {
	test("is off until every setting is there, with a key of its own", async () => {
		for (const [name, value] of [
			["ALCHEMY_ADOPT_API_KEY", ""],
			["ALCHEMY_ADOPT_API_KEY", LIVE_KEY],
			["ALCHEMY_ADOPT_OWNER_ID", "somebody"],
			["ALCHEMY_API_KEY", ""],
			["ALCHEMY_WRITES", ""],
		] as const) {
			Object.assign(process.env, SETTINGS, { [name]: value });
			// biome-ignore lint/performance/noAwaitInLoops: one setting at a time
			expect(await linkOf(), name).toBeNull();
			const res = await send(root, "POST", path(), INPUT);
			expect(res.status, name).toBe(409);
			expect(await errorCode(res), name).toBe("HOST_CONNECT_OFF");
		}
		expect(seen).toHaveLength(0);
	});

	test("needs root and a good input", async () => {
		expect((await send(admin, "POST", path(), INPUT)).status).toBe(403);
		expect((await send(admin, "DELETE", path())).status).toBe(403);
		for (const bad of [
			{ unit: "tf2" },
			{ ipv4: "example.com" },
			{ place: "the moon" },
		]) {
			// biome-ignore lint/performance/noAwaitInLoops: one request at a time keeps failures readable
			const res = await send(root, "POST", path(), { ...INPUT, ...bad });
			expect(res.status, JSON.stringify(bad)).toBe(400);
		}
		expect(seen).toHaveLength(0);
	});

	test("tells Alchemy, keeps the id and shows the token in this answer only", async () => {
		expect(await linkOf()).toBe("connect");
		const res = await send(root, "POST", path(), INPUT);
		expect(res.status).toBe(201);
		const body = (await res.json()) as HostConnected;
		expect(body).toEqual({
			agentToken: AGENT_TOKEN,
			alchemyId: MADE,
			controlPlaneUrl: SETTINGS.ALCHEMY_API_URL ?? "",
		});
		expect(seen).toHaveLength(1);
		expect(seen[0]?.auth).toBe(`Bearer ${ADOPT_KEY}`);
		expect(JSON.parse(seen[0]?.body ?? "")).toMatchObject({
			fileOwner: "1001:1001",
			gameId: "tf2",
			ipv4: "203.0.113.7",
			location: "southeastasia",
			ownerUserId: OWNER,
			ports: [
				{ port: 27_016, protocol: "udp" },
				{ port: 27_016, protocol: "tcp" },
			],
			unit: "tf2.service",
		});
		expect(await alchemyIdOf()).toBe(MADE);
		expect(await linkOf()).toBe("disconnect");
		const log = await logMessages();
		expect(log.some((m) => m.includes("connected titan.tf SG 1"))).toBe(true);
		const kept = JSON.stringify([
			log,
			await IdempotencyRecordModel.find({}).lean(),
			await GameServerModel.find({}).lean(),
		]);
		expect(kept).not.toContain(AGENT_TOKEN);
		const again = await send(root, "POST", path(), INPUT);
		expect(await errorCode(again)).toBe("HOST_CONNECTED_ALREADY");
	});

	test("says so when Alchemy has the address already", async () => {
		addressTaken = true;
		const res = await send(root, "POST", path(), INPUT);
		expect(res.status).toBe(409);
		expect(await errorCode(res)).toBe("HOST_ADDRESS_TAKEN");
		expect(await alchemyIdOf()).toBeUndefined();
	});

	test("takes the server back out when somebody else connected it meanwhile", async () => {
		const other = "c".repeat(24);
		onAdopt = () =>
			GameServerModel.updateOne(
				{ _id: serverId },
				{ $set: { alchemyId: other } }
			).exec();
		const res = await send(root, "POST", path(), INPUT);
		expect(await errorCode(res)).toBe("HOST_CONNECTED_ALREADY");
		expect(await alchemyIdOf()).toBe(other);
		expect(known.has(MADE)).toBe(false);
	});
});

describe("disconnect", () => {
	const link = (alchemyId: string, alchemyKey = "live") =>
		GameServerModel.updateOne(
			{ _id: serverId },
			{ $set: { alchemyId, alchemyKey } }
		);

	test("detaches at Alchemy and drops the link", async () => {
		await send(root, "POST", path(), INPUT);
		expect((await send(root, "DELETE", path())).status).toBe(200);
		expect(known.has(MADE)).toBe(false);
		expect(await alchemyIdOf()).toBeUndefined();
		expect(await linkOf()).toBe("connect");
		expect(
			(await logMessages()).some((m) => m.includes("disconnected titan.tf"))
		).toBe(true);
	});

	test("keeps a server Alchemy itself hosts", async () => {
		const hosted = "d".repeat(24);
		known.add(hosted);
		await link(hosted);
		const res = await send(root, "DELETE", path());
		expect(res.status).toBe(409);
		expect(await errorCode(res)).toBe("HOST_NOT_FROM_HERE");
		expect(await alchemyIdOf()).toBe(hosted);
	});

	test("drops the link to a server that is gone at Alchemy", async () => {
		await link("e".repeat(24));
		expect((await send(root, "DELETE", path())).status).toBe(200);
		expect(await alchemyIdOf()).toBeUndefined();
	});

	test("never touches a server a player bought, or one without a link", async () => {
		const none = await send(root, "DELETE", path());
		expect(await errorCode(none)).toBe("HOST_NOT_FROM_HERE");
		await link("f".repeat(24), "shop");
		expect(await linkOf()).toBeNull();
		const bought = await send(root, "DELETE", path());
		expect(await errorCode(bought)).toBe("HOST_NOT_FROM_HERE");
		expect(seen).toHaveLength(0);
	});
});
