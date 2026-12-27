// When the trade bot's account may be the farm target (#1950): only with a bot
// that works and has nothing to do.
import { beforeEach, describe, expect, spyOn, test } from "bun:test";
import {
	ExchangeOrderModel,
	KeyPaymentOrderModel,
	TradeBotDonationModel,
	TradeBotHeartbeatModel,
} from "@hype/db";

import { clearCache } from "../stats/cache";
import { recordHeartbeat, releaseLease } from "./bot-status";
import { LEASE_TTL_MS } from "./config";
import { farmTargetWanted, readFarmTarget } from "./farm-target";
import { config, ObjectId, registerTradebotSuite } from "./tradebot.fixtures";

registerTradebotSuite();

const BOT = "a".repeat(32);
const NOW = new Date("2026-12-27T12:00:00Z");

const beat = (extra: { healthy?: boolean; paused?: boolean } = {}, at = NOW) =>
	recordHeartbeat(
		{ healthy: true, instanceId: BOT, paused: false, ...extra },
		at
	);

let seq = 0;
/** An order for one key, as far as the farm target cares about it. */
function order(fields: Record<string, unknown>) {
	seq += 1;
	return KeyPaymentOrderModel.create({
		code: `TITAN-FARM-${seq}`,
		expiresAt: new Date(NOW.getTime() + 60_000),
		keysRequired: 1,
		months: 0,
		steamId: "76561198000000002",
		userId: new ObjectId(),
		...fields,
	});
}

/** A row of the exchange, written as it is stored. */
const exchange = (fields: Record<string, unknown>) =>
	ExchangeOrderModel.collection.insertOne({
		date: NOW,
		userId: new ObjectId(),
		...fields,
	});

const answer = () => readFarmTarget(config, NOW);

beforeEach(async () => {
	clearCache("tradebot:farm-target");
	await Promise.all([
		ExchangeOrderModel.deleteMany({}),
		KeyPaymentOrderModel.deleteMany({}),
		TradeBotDonationModel.deleteMany({}),
		TradeBotHeartbeatModel.deleteMany({}),
	]);
});

describe("the state of the bot", () => {
	test("a bot that works and has nothing to do: yes", async () => {
		await beat();
		expect(await answer()).toBe(true);
	});

	test("no report at all: no, also where the site takes any bot as online", async () => {
		expect(config.heartbeatMaxAgeMs).toBeNull();
		expect(await answer()).toBe(false);
	});

	test("the last report is too old: no", async () => {
		await beat({}, new Date(NOW.getTime() - LEASE_TTL_MS + 1000));
		expect(await answer()).toBe(true);
		await TradeBotHeartbeatModel.updateOne(
			{ _id: "bot" },
			{ $set: { at: new Date(NOW.getTime() - LEASE_TTL_MS) } }
		);
		expect(await answer()).toBe(false);
	});

	test.each([
		["is not healthy", { healthy: false }],
		["is paused", { paused: true }],
	])("the bot %s: no", async (_label, extra) => {
		await beat(extra);
		expect(await answer()).toBe(false);
	});

	test("the bot was stopped: no", async () => {
		await beat();
		await releaseLease(BOT);
		expect(await answer()).toBe(false);
	});

	test("the trade bot is switched off on the site: no", async () => {
		await beat();
		expect(await readFarmTarget({ ...config, enabled: false }, NOW)).toBe(
			false
		);
	});
});

describe("work of the bot", () => {
	beforeEach(() => beat());

	test.each(["pending", "accepted", "held"])(
		"an order that is %s: no",
		async (status) => {
			await order({ status });
			expect(await answer()).toBe(false);
		}
	);

	test.each(["sending", "sent"])(
		"a closed order whose offer is %s: no",
		async (state) => {
			await order({ botOffer: { state }, status: "cancelled" });
			expect(await answer()).toBe(false);
		}
	);

	test.each([
		["a new withdrawal", {}],
		["an approved withdrawal", { payout: { state: "approved" } }],
		["a withdrawal on its way", { payout: { state: "sent" } }],
		["a withdrawal staff look at", { payout: { state: "review" } }],
	])("%s: no", async (_label, fields) => {
		await exchange({ status: "pending", type: "Withdraw Gems", ...fields });
		expect(await answer()).toBe(false);
	});

	test("metal a player said they will send: no", async () => {
		await exchange({ status: "awaiting_trade", type: "Buy Gems" });
		expect(await answer()).toBe(false);
	});

	test("a gift the bot is accepting: no", async () => {
		await TradeBotDonationModel.create({
			_id: "7000000900",
			state: "accepting",
			steamId: "76561198000000002",
		});
		expect(await answer()).toBe(false);
	});

	test("finished work does not count", async () => {
		await Promise.all([
			order({ botOffer: { state: "closed" }, status: "fulfilled" }),
			// Kept on the order for good, long after staff looked at it.
			order({ botOffer: { state: "extra" }, status: "fulfilled" }),
			order({ botOffer: { state: "failed" }, status: "expired" }),
			order({ status: "cancelled" }),
			order({ status: "failed" }),
			exchange({ status: "delivered", type: "Withdraw Gems" }),
			// A card payment has nothing to do with the bot.
			exchange({ status: "awaiting_payment", type: "Buy Gems" }),
			TradeBotDonationModel.create({
				_id: "7000000901",
				receivedAt: NOW,
				state: "received",
				steamId: "76561198000000002",
			}),
		]);
		expect(await answer()).toBe(true);
	});
});

test("many questions in a moment read the database once", async () => {
	await beat({}, new Date());
	const reads = spyOn(TradeBotHeartbeatModel, "findById");
	try {
		const answers = await Promise.all(
			Array.from({ length: 5 }, () => farmTargetWanted(config))
		);
		expect(answers).toEqual([true, true, true, true, true]);
		expect(reads).toHaveBeenCalledTimes(1);
	} finally {
		reads.mockRestore();
	}
});
