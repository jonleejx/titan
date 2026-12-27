// GET /api/tradebot/farm-target through createApp(), as the Idle server and the
// account's own PC call it: no key, no sign-in, and only yes or no comes back.
import { afterAll, beforeAll, beforeEach, expect, spyOn, test } from "bun:test";
import { createHash } from "node:crypto";
import {
	clearTestDatabase,
	resetTestDatabase,
	SERVER_TEST_DB_URL,
} from "../testing/db";

process.env.DATABASE_URL = SERVER_TEST_DB_URL;
process.env.JOBS_ENABLED = "false";
process.env.TRADEBOT_ENABLED = "true";
process.env.TRADEBOT_API_TOKEN_SHA256 = createHash("sha256")
	.update("bot-token-for-farm-target-tests-0123456789")
	.digest("hex");
process.env.TRADEBOT_HMAC_SECRET =
	"hmac-secret-for-farm-target-tests-0123456789";
process.env.TRADEBOT_BOT_STEAMID = "76561198000000001";
process.env.TRADEBOT_TRADE_URL =
	"https://steamcommunity.com/tradeoffer/new/?partner=39734273&token=abcdEFGH";

const { KeyPaymentOrderModel, mongoose, TradeBotHeartbeatModel } = await import(
	"@hype/db"
);
const { createApp } = await import("../app");
const { clearCache } = await import("../services/stats/cache");
const { recordHeartbeat } = await import("../services/tradebot/bot-status");

const app = createApp();
const ask = () => app.request("/api/tradebot/farm-target");

beforeAll(async () => {
	await mongoose.connection.asPromise();
	await resetTestDatabase();
}, 60_000);

beforeEach(async () => {
	clearCache("tradebot:farm-target");
	await Promise.all([
		KeyPaymentOrderModel.deleteMany({}),
		TradeBotHeartbeatModel.deleteMany({}),
	]);
	await recordHeartbeat({
		healthy: true,
		instanceId: "b".repeat(32),
		paused: false,
	});
});

afterAll(async () => {
	await clearTestDatabase();
	await mongoose.disconnect();
});

test("yes while the bot works and has nothing to do, for a caller without a key", async () => {
	const res = await ask();
	expect(res.status).toBe(200);
	expect(await res.json()).toEqual({ wanted: true });
	// No proxy or browser may answer with an old yes.
	expect(res.headers.get("cache-control")).toBe("private, no-store");
	// Room for both callers behind one address (24 a minute).
	expect(Number(res.headers.get("x-ratelimit-limit"))).toBeGreaterThan(48);
});

test("no while there is an order, without a word about it", async () => {
	await KeyPaymentOrderModel.create({
		code: "TITAN-FARM-ROUTE",
		expiresAt: new Date(Date.now() + 60_000),
		keysRequired: 1,
		months: 0,
		steamId: "76561198000000002",
		userId: new mongoose.Types.ObjectId(),
	});
	const res = await ask();
	expect(res.status).toBe(200);
	expect(await res.json()).toEqual({ wanted: false });
});

test("no when the state cannot be read, and the next question tries again", async () => {
	const broken = spyOn(TradeBotHeartbeatModel, "findById").mockImplementation(
		() => {
			throw new Error("database away");
		}
	);
	try {
		const res = await ask();
		expect(res.status).toBe(200);
		expect(await res.json()).toEqual({ wanted: false });
	} finally {
		broken.mockRestore();
	}
	expect(await (await ask()).json()).toEqual({ wanted: true });
});
