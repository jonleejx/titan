// Purchases follow Alchemy, against a fake one (titantf/titan#672): a payment
// puts the server on Titan also when it comes late, a stopped one goes off
// without being lost, and no mistake on our side ends a paid server.
import {
	afterAll,
	afterEach,
	beforeAll,
	beforeEach,
	describe,
	expect,
	test,
} from "bun:test";
import {
	GameServerModel,
	mongoose,
	ServerPurchaseModel,
	SponsoredServerModel,
	UserModel,
} from "@hype/db";

import {
	clearTestDatabase,
	resetTestDatabase,
	SERVER_TEST_DB_URL,
} from "../../../../testing/db";
import { roleTitleSyncsSettled } from "../../../titles/role-sync-soon";
import {
	ADDRESS,
	addPurchase,
	addServer,
	alchemy,
	BUYER,
	BUYER_STEAM,
	callList,
	DAY,
	type FakeServer,
	pay,
	readPurchase,
	startAlchemy,
	stopAlchemy,
} from "./fakes.testing";
import { SERVER_NOT_FOUND } from "./payment";
import { runPurchaseSync, syncFromWebhook, syncPurchase } from "./reconcile";
import { ADDRESS_TAKEN } from "./registry";

const TOKEN_HASH = "a".repeat(64);
const ago = (ms: number) => new Date(Date.now() - ms);

/** A purchase and its server, which is not paid yet. */
async function waiting(
	over: Record<string, unknown> = {}
): Promise<{ id: string; server: FakeServer }> {
	const server = addServer("");
	const id = await addPurchase({ alchemyId: server.id, ...over });
	server.externalRef = id;
	return { id, server };
}

/** A paid server that is on Titan and has its token. */
async function running() {
	const { id, server } = await waiting();
	pay(server);
	await syncPurchase(id);
	await GameServerModel.updateOne(
		{ alchemyId: server.id },
		{ $set: { apiKeyHash: TOKEN_HASH } }
	);
	await ServerPurchaseModel.updateOne(
		{ _id: id },
		{ $set: { setup: "ready" } }
	);
	return { id, server };
}

const registryRow = (server: FakeServer) =>
	GameServerModel.findOne({ alchemyId: server.id })
		.select("+apiKeyHash")
		.lean();

/** Whether the server is on Titan, has its token and has a sponsor. */
async function onTitan(server: FakeServer) {
	const row = await registryRow(server);
	const sponsor = await SponsoredServerModel.findOne({
		gameServerId: row?._id,
	}).lean();
	return {
		enabled: row?.enabled,
		sponsored: sponsor?.active,
		token: row?.apiKeyHash === TOKEN_HASH,
	};
}
const ON = { enabled: true, sponsored: true, token: true };

/** The paid time of a purchase ended `ms` ago, and Alchemy stopped it. */
async function stopSince(id: string, server: FakeServer, ms: number) {
	const paidUntil = ago(ms);
	await ServerPurchaseModel.updateOne({ _id: id }, { $set: { paidUntil } });
	server.billing.currentPeriodEnd = paidUntil.toISOString();
	server.status = "suspended";
}

const runJob = () =>
	runPurchaseSync({
		log: () => undefined,
		signal: new AbortController().signal,
	});

beforeAll(async () => {
	await mongoose.connect(SERVER_TEST_DB_URL);
	await resetTestDatabase();
	await Promise.all(
		[GameServerModel, ServerPurchaseModel, SponsoredServerModel].map((m) =>
			m.syncIndexes()
		)
	);
}, 60_000);
beforeEach(async () => {
	await clearTestDatabase();
	startAlchemy();
});
afterEach(() => roleTitleSyncsSettled());
afterAll(async () => {
	stopAlchemy();
	await clearTestDatabase();
	await mongoose.disconnect();
});

describe("a payment", () => {
	test("puts the server on Titan with its owner, once", async () => {
		const { id, server } = await waiting();
		pay(server);
		const row = await syncPurchase(id);
		const until = new Date(server.billing.currentPeriodEnd ?? 0);
		expect(row).toMatchObject({
			checkoutUrl: null,
			paidUntil: until,
			payment: "paid",
			setup: "machine",
		});
		const made = await registryRow(server);
		expect(made).toMatchObject({
			address: ADDRESS,
			alchemyKey: "shop",
			enabled: true,
			trust: "community",
		});
		expect(String(row?.gameServerId)).toBe(String(made?._id));
		const sponsor = await SponsoredServerModel.findOne({}).lean();
		expect(sponsor).toMatchObject({
			active: true,
			paidUntil: new Date(until.getTime() + 3 * DAY),
			source: "bought",
			steamId: BUYER_STEAM,
		});
		expect(String(sponsor?.userId)).toBe(String(BUYER));

		const again = await syncPurchase(id);
		expect(again?.setupRequestedAt).toEqual(row?.setupRequestedAt ?? null);
		expect(await GameServerModel.countDocuments({})).toBe(1);
		expect(await SponsoredServerModel.countDocuments({})).toBe(1);
	});

	test("without an address yet starts the setup; the rows come later", async () => {
		const { id, server } = await waiting();
		pay(server);
		server.connectAddress = null;
		server.status = "provisioning";
		expect(await syncPurchase(id)).toMatchObject({
			gameServerId: null,
			payment: "paid",
			setup: "machine",
		});
		expect(await GameServerModel.countDocuments({})).toBe(0);
		pay(server);
		expect((await syncPurchase(id))?.gameServerId).not.toBeNull();
	});

	test("that comes late opens the purchase again", async () => {
		const { id, server } = await waiting({
			createdAt: ago(25 * 3_600_000),
			endedAt: ago(60_000),
			endReason: "unpaid",
			payment: "ended",
		});
		pay(server);
		expect(await runJob()).toEqual({ failed: 0, synced: 0 });
		await ServerPurchaseModel.updateOne(
			{ _id: id },
			{ $set: { checkedAt: ago(3_600_000) } }
		);
		expect(await runJob()).toEqual({ failed: 0, synced: 1 });
		expect(await readPurchase(id)).toMatchObject({
			endedAt: null,
			endReason: null,
			payment: "paid",
			setup: "machine",
		});
		expect((await registryRow(server))?.enabled).toBe(true);
	});

	test("does not take the address of somebody else's server", async () => {
		const other = await GameServerModel.create({ address: ADDRESS });
		const { id, server } = await waiting();
		pay(server);
		await syncPurchase(id);
		expect(await readPurchase(id)).toMatchObject({
			gameServerId: null,
			payment: "paid",
			setupMessage: ADDRESS_TAKEN,
		});
		const kept = await GameServerModel.findById(other._id).lean();
		expect(kept).toMatchObject({ address: ADDRESS, enabled: true });
		expect(await SponsoredServerModel.countDocuments({})).toBe(0);
	});
});

describe("a renewal that failed", () => {
	test("leaves the server on Titan for three days", async () => {
		const { id, server } = await running();
		server.status = "suspended";
		const row = await syncPurchase(id);
		expect(row?.payment).toBe("overdue");
		expect(row?.paidUntil?.getTime()).toBeLessThanOrEqual(Date.now());
		expect(await onTitan(server)).toEqual(ON);
	});

	test("then takes it off, and a late payment brings it back", async () => {
		const { id, server } = await running();
		await stopSince(id, server, 5 * DAY);
		expect((await syncPurchase(id))?.payment).toBe("overdue");
		expect(await onTitan(server)).toEqual({
			enabled: false,
			sponsored: false,
			token: true,
		});
		pay(server);
		expect(await syncPurchase(id)).toMatchObject({
			payment: "paid",
			setup: "ready",
		});
		expect(await onTitan(server)).toEqual(ON);
	});

	test("is the end when the player stopped the plan", async () => {
		const { id, server } = await running();
		await stopSince(id, server, 60_000);
		server.billing.cancelAtPeriodEnd = true;
		expect(await syncPurchase(id)).toMatchObject({
			endReason: "over",
			payment: "ended",
		});
		expect(await onTitan(server)).toEqual({
			enabled: false,
			sponsored: false,
			token: false,
		});
		expect(callList().join()).not.toContain("DELETE");
	});

	test("that is over leaves a server alone that staff gave away", async () => {
		const { id, server } = await running();
		server.status = "deleting";
		await syncPurchase(id);
		const row = await registryRow(server);
		await SponsoredServerModel.updateOne(
			{ gameServerId: row?._id },
			{ $set: { active: true, source: "adopted" } }
		);
		await GameServerModel.updateOne(
			{ _id: row?._id },
			{ $set: { apiKeyHash: TOKEN_HASH, enabled: true } }
		);
		await syncPurchase(id);
		expect(await onTitan(server)).toEqual(ON);
		// Nor does a payment that comes after that take it back.
		pay(server);
		expect((await syncPurchase(id))?.payment).toBe("paid");
		const sponsor = await SponsoredServerModel.findOne({
			gameServerId: row?._id,
		}).lean();
		expect(sponsor).toMatchObject({ active: true, source: "adopted" });
	});
});

describe("a player who deleted the account", () => {
	test("has no server on Titan any more, and it does not come back", async () => {
		const { id, server } = await running();
		await UserModel.deleteOne({ _id: BUYER });
		await SponsoredServerModel.deleteMany({ userId: BUYER });
		await syncPurchase(id);
		expect(await SponsoredServerModel.countDocuments()).toBe(0);
		expect((await onTitan(server)).enabled).toBe(false);
		expect((await readPurchase(id)).payment).toBe("paid");
	});
});

describe("a paid server Alchemy does not find", () => {
	test("stays paid and on Titan: our key may be wrong", async () => {
		const { id, server } = await running();
		alchemy.servers.delete(server.id);
		expect(await syncPurchase(id)).toMatchObject({
			payment: "paid",
			setup: "ready",
			setupMessage: SERVER_NOT_FOUND,
		});
		expect(await onTitan(server)).toEqual(ON);
		alchemy.servers.set(server.id, server);
		expect((await syncPurchase(id))?.setupMessage).toBe("");
	});

	test("is over three days after its paid time", async () => {
		const { id, server } = await running();
		await stopSince(id, server, 4 * DAY);
		alchemy.servers.delete(server.id);
		expect(await syncPurchase(id)).toMatchObject({
			endReason: "over",
			payment: "ended",
		});
		expect((await onTitan(server)).enabled).toBe(false);
	});

	test("and one that does not answer change nothing", async () => {
		const { id, server } = await running();
		await stopSince(id, server, 40 * DAY);
		alchemy.isDown = true;
		await expect(syncPurchase(id)).rejects.toThrow();
		expect((await readPurchase(id)).payment).toBe("paid");
		expect(await onTitan(server)).toEqual(ON);
	});
});

describe("a checkout nobody paid", () => {
	test("is given up after 24 hours, and its server is deleted", async () => {
		const young = await waiting({ createdAt: ago(23 * 3_600_000) });
		const old = await waiting({ createdAt: ago(25 * 3_600_000) });
		expect(await runJob()).toEqual({ failed: 0, synced: 2 });
		expect((await readPurchase(young.id)).payment).toBe("unpaid");
		expect(await readPurchase(old.id)).toMatchObject({
			alchemyId: old.server.id,
			checkoutUrl: null,
			endReason: "unpaid",
			payment: "ended",
		});
		expect([...alchemy.servers.keys()]).toEqual([young.server.id]);
		expect(callList().filter((call) => call.startsWith("DELETE"))).toEqual([
			`DELETE /servers/${old.server.id}`,
		]);
	});

	test("but paid in the last second is not deleted", async () => {
		const { id, server } = await waiting({ createdAt: ago(25 * 3_600_000) });
		alchemy.afterAnswer = () => pay(server);
		expect((await syncPurchase(id))?.payment).toBe("paid");
		expect(alchemy.servers.has(server.id)).toBe(true);
		expect(callList().join()).not.toContain("DELETE");
	});

	test("that never opened ends, unless Alchemy has its server", async () => {
		const opening = { createdAt: ago(15 * 60_000), payment: "opening" };
		const lost = await addPurchase(opening);
		const made = await addPurchase(opening);
		const server = addServer(made);
		expect((await syncPurchase(lost))?.payment).toBe("ended");
		expect(await syncPurchase(made)).toMatchObject({
			alchemyId: server.id,
			payment: "unpaid",
		});
	});
});

test("an older answer never replaces a newer one", async () => {
	const { id, server } = await running();
	alchemy.afterAnswer = async () => {
		server.status = "suspended";
		await syncPurchase(id);
	};
	// This run read "active" first and gets its answer last.
	expect((await syncPurchase(id))?.payment).toBe("overdue");
	expect((await readPurchase(id)).payment).toBe("overdue");
});

describe("a message from Alchemy", () => {
	test("finds the purchase by either id and reads it again", async () => {
		const { id, server } = await waiting();
		pay(server);
		const byRef = { externalRef: id, serverId: server.id };
		expect(await syncFromWebhook(byRef)).toBe("done");
		expect((await readPurchase(id)).payment).toBe("paid");
		server.status = "suspended";
		const byServer = { externalRef: null, serverId: server.id };
		expect(await syncFromWebhook(byServer)).toBe("done");
		expect((await readPurchase(id)).payment).toBe("overdue");
	});

	test("about a server that is not ours asks nobody", async () => {
		const strange = String(new mongoose.Types.ObjectId());
		for (const externalRef of [null, strange, "titan-test-1"]) {
			const message = { externalRef, serverId: strange };
			// biome-ignore lint/performance/noAwaitInLoops: one message at a time
			expect(await syncFromWebhook(message)).toBe("unknown");
		}
		expect(alchemy.calls).toEqual([]);
	});
});

describe("the job", () => {
	test("asks nobody without purchases, and ends nothing without the key", async () => {
		expect(await runJob()).toEqual({ failed: 0, synced: 0 });
		const { id } = await waiting({ createdAt: ago(2 * DAY) });
		delete process.env.ALCHEMY_SHOP_API_KEY;
		expect(await runJob()).toEqual({ failed: 0, synced: 0 });
		expect((await readPurchase(id)).payment).toBe("unpaid");
		expect(alchemy.calls).toEqual([]);
	});

	test("stops at the first purchase while Alchemy is down", async () => {
		await waiting();
		await waiting();
		alchemy.isDown = true;
		expect(await runJob()).toEqual({ failed: 1, synced: 0 });
		expect(alchemy.calls).toHaveLength(1);
	});
});
