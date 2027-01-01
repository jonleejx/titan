// Farm time of the Idle server (`!farmshop`, #1754) for keys or Refined Metal
// through the bot: the fixed rate, one trade offer pays once, Titan+ needs
// none, and a trade that Steam reverses takes back what is left.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";

import { BOT_FARM_PERKS } from "@hype/contracts/bot-farm-time";
import {
	FarmPerkTimeModel,
	FeatureFlagModel,
	KeyPaymentModel,
	KeyPaymentOrderModel,
	KeyTradeOfferModel,
	mongoose,
	NotificationModel,
	ProfileModel,
} from "@hype/db";
import { FARM_POOLS } from "@hype/game-contract";
import {
	clearTestDatabase,
	resetTestDatabase,
	SERVER_TEST_DB_URL,
} from "../../testing/db";
import { ownTradeUrl } from "../../testing/trade-url";
import { setFlag } from "../core/flags";
import { readFarmPerks } from "../game/farm/perks";
import { claimOrder } from "./bot-orders";
import { type TradebotConfig, tradebotConfigFromEnv } from "./config";
import { type FulfilInput, fulfilOrder } from "./fulfil";
import { createOrder } from "./orders";
import { recordTradeVerification } from "./refunds";

const config: TradebotConfig = {
	...tradebotConfigFromEnv({}),
	botSteamId: "76561198000000001",
	enabled: true,
	heartbeatMaxAgeMs: null,
	maxBotFulfilsPerHour: 10_000,
};
const HOUR = 3600;
const admin = new mongoose.Types.ObjectId();

let seq = 0;
const nextId = () => {
	seq += 1;
	return String(8_100_000_000 + seq);
};

async function makeUser(plusUntil?: Date) {
	const userId = new mongoose.Types.ObjectId();
	const steamId = String(76_561_198_300_000_000n + BigInt(seq));
	seq += 1;
	await ProfileModel.create({
		name: `farmer${steamId}`,
		steamId,
		tradeUrl: ownTradeUrl(steamId),
		userId,
		...(plusUntil ? { plusUntil } : {}),
	});
	return { steamId, userId };
}

type Request = Parameters<typeof createOrder>[1];

/** An order the bot has claimed, with the report it sends for the trade. */
async function claimed(request: Request) {
	const user = await makeUser();
	const { order } = await createOrder(user.userId, request, config);
	const tradeOfferId = nextId();
	await claimOrder({ orderId: order.id, partner: user.steamId, tradeOfferId });
	const fulfil: FulfilInput = {
		assetIds: Array.from({ length: order.itemCount }, nextId),
		item: order.give,
		orderId: order.id,
		receivedAt: new Date(),
		source: "bot",
		tradeId: `9${tradeOfferId}`,
		tradeOfferId,
		tradeStatus: 3,
	};
	return { fulfil, order, tradeOfferId, user };
}

const timeOf = async (userId: mongoose.Types.ObjectId) =>
	(await FarmPerkTimeModel.findOne({ userId }).lean())?.seconds ?? {};

beforeAll(async () => {
	await mongoose.connect(process.env.TRADEBOT_TEST_DB ?? SERVER_TEST_DB_URL);
	await resetTestDatabase();
	await Promise.all(
		[
			FarmPerkTimeModel,
			FeatureFlagModel,
			KeyPaymentModel,
			KeyPaymentOrderModel,
			KeyTradeOfferModel,
			NotificationModel,
			ProfileModel,
		].map((m) => m.init())
	);
	await setFlag("botFarmOrders", true, admin);
}, 60_000);

afterAll(async () => {
	await clearTestDatabase();
	await mongoose.disconnect();
});

describe("farm time for keys or metal", () => {
	test("the perks on sale are the ones of the game", () => {
		expect([...BOT_FARM_PERKS].sort()).toEqual([...FARM_POOLS].sort());
	});

	test.each([
		[{ amount: 1, give: "keys", perk: "god" }, 10 * HOUR],
		[{ amount: 1, give: "keys", perk: "all" }, 5 * HOUR],
		[{ amount: 1, give: "refined", perk: "crit" }, 540],
		[{ amount: 200, give: "refined", perk: "all" }, 200 * 270],
	] as const)("%p", async (request, payout) => {
		const user = await makeUser();
		const { order } = await createOrder(
			user.userId,
			{ ...request, want: "farm" },
			config
		);
		expect(order).toMatchObject({
			give: request.give,
			itemCount: request.amount,
			payout,
			perk: request.perk,
			product: "farm",
		});
	});

	test("too many keys are not offered, and Titan+ has nothing to buy", async () => {
		const request = { give: "keys", perk: "all", want: "farm" } as const;
		const user = await makeUser();
		await expect(
			createOrder(user.userId, { ...request, amount: 101 }, config)
		).rejects.toMatchObject({ status: 400 });
		const plus = await makeUser(new Date(Date.now() + 86_400_000));
		await expect(
			createOrder(plus.userId, { ...request, amount: 1 }, config)
		).rejects.toMatchObject({ code: "PLUS_INCLUDED", status: 409 });
	});

	test("nothing is sold while the switch is off", async () => {
		const request = {
			amount: 1,
			give: "keys",
			perk: "all",
			want: "farm",
		} as const;
		const { userId } = await makeUser();
		// No row is the default: off.
		await FeatureFlagModel.deleteMany({ key: "botFarmOrders" });
		await expect(createOrder(userId, request, config)).rejects.toMatchObject({
			code: "BOT_FARM_ORDERS_OFF",
			status: 503,
		});
		expect(await KeyPaymentOrderModel.countDocuments({ userId })).toBe(0);
		// The rest of the bot's trades go on.
		const other = await createOrder(
			userId,
			{ amount: 5, give: "refined", want: "gems" },
			config
		);
		expect(other.created).toBe(true);
		await setFlag("botFarmOrders", true, admin);
	});

	test("an order from before the switch went off is still paid", async () => {
		const { fulfil, user } = await claimed({
			amount: 1,
			give: "keys",
			perk: "speed",
			want: "farm",
		});
		await setFlag("botFarmOrders", false, admin);
		await fulfilOrder(fulfil, config);
		await setFlag("botFarmOrders", true, admin);
		expect(await timeOf(user.userId)).toMatchObject({ speed: 10 * HOUR });
	});

	test("the bot's report adds the time once and switches the perk on", async () => {
		const { fulfil, user } = await claimed({
			amount: 2,
			give: "refined",
			perk: "ammo",
			want: "farm",
		});
		const results = await Promise.all(
			Array.from({ length: 4 }, () => fulfilOrder(fulfil, config))
		);
		expect(results.filter((r) => !r.duplicate)).toHaveLength(1);
		expect((await fulfilOrder(fulfil, config)).duplicate).toBe(true);
		expect(await timeOf(user.userId)).toMatchObject({ ammo: 1080 });
		const state = await readFarmPerks(user.userId);
		expect(state.mask).toBeGreaterThan(0);
	});

	test("a reversed trade takes back what is left and counts the rest as owed", async () => {
		const { fulfil, tradeOfferId, user } = await claimed({
			amount: 2,
			give: "refined",
			perk: "god",
			want: "farm",
		});
		await fulfilOrder(fulfil, config);
		await FarmPerkTimeModel.updateOne(
			{ userId: user.userId },
			{ $set: { "seconds.god": 300 } }
		);
		const report = { tradeOfferId, tradeStatus: 7 };
		expect(await recordTradeVerification(report)).toEqual({ reversed: true });
		await recordTradeVerification(report);
		expect(await timeOf(user.userId)).toMatchObject({ god: 0 });
		const payment = await KeyPaymentModel.findOne({ tradeOfferId }).lean();
		expect(payment?.refund).toMatchObject({
			owedAmount: 780,
			revokedAmount: 300,
		});
		// Told once, in words: farm time is never written as gems.
		const told = await NotificationModel.find({
			recipientId: user.userId,
			type: "tradebot.reversed",
		}).lean<{ message: string }[]>();
		expect(told).toHaveLength(1);
		expect(told[0]?.message).toContain(
			"so the farm time you got for it was taken back, except 13 minutes of farm time you had already spent."
		);
	});
});
