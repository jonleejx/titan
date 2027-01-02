/// <reference types="bun" />
// What a signed message pays (#678): 10 gems once per ad through the wallet
// ledger, at most 10 ads a day, also when messages come at the same time, and
// nothing for a replay, a second claim or a player who was on a server.
import { describe, expect, setDefaultTimeout, test } from "bun:test";
import {
	REWARDED_AD_GEMS,
	REWARDED_ADS_PER_DAY,
} from "@hype/contracts/rewarded-ads-rules";
import { RewardedAdViewModel } from "@hype/db";

import { ledgerOf, race, setupTestDb } from "../commerce/test-helpers";
import { type AdMessage, settleRewardedAd } from "./settle";
import {
	adPay,
	after,
	banPlayer,
	deliver,
	makeViewer,
	NOON,
	newTransaction,
	playOnServer,
	startedAd,
} from "./testing";
import { VIEW_LIFE_MS } from "./views";

setDefaultTimeout(60_000);
setupTestDb("rewarded-ads-settle");

const MINUTE = 60_000;
const NOTHING = { entries: 0, gems: 0, paid: 0 };
const ONE_AD = { entries: 1, gems: REWARDED_AD_GEMS, paid: 1 };

const viewOf = (id: string) => RewardedAdViewModel.findById(id).orFail().lean();

describe("a finished ad", () => {
	test("pays 10 gems with one wallet entry that names the ad", async () => {
		const player = await makeViewer();
		const message = await startedAd(player);
		expect(await settleRewardedAd(message, after(MINUTE))).toEqual({
			result: "paid",
		});
		expect(REWARDED_AD_GEMS).toBe(10);
		expect(await adPay(player.oid)).toEqual(ONE_AD);
		const [entry] = await ledgerOf(player.oid, "ads.rewarded");
		expect(entry).toMatchObject({
			meta: { transactionId: message.transactionId },
			refType: "RewardedAdView",
		});
		const view = await viewOf(message.viewId);
		expect(view).toMatchObject({
			status: "paid",
			transactionId: message.transactionId,
		});
		// Kept: a message for it that comes months later is still a repeat.
		expect(view.expiresAt).toBeUndefined();
	});

	test("a replay and a second message for the ad pay nothing", async () => {
		const player = await makeViewer();
		const message = await startedAd(player);
		expect(await deliver(message)).toBe("paid");
		expect(await deliver(message, after(MINUTE))).toBe("repeat");
		const again = { ...message, transactionId: newTransaction() };
		expect(await deliver(again)).toBe("repeat");
		expect(await adPay(player.oid)).toEqual(ONE_AD);
	});

	test("a transaction id that paid one ad pays no other", async () => {
		const player = await makeViewer();
		const first = await startedAd(player);
		const second = await startedAd(player);
		expect(await deliver(first)).toBe("paid");
		expect(
			await deliver({ ...second, transactionId: first.transactionId })
		).toBe("repeat");
		expect(await adPay(player.oid)).toEqual(ONE_AD);
		// The second ad itself still pays with its own id.
		expect(await deliver(second)).toBe("paid");
	});

	test("the same message eight times at once pays once", async () => {
		const player = await makeViewer();
		const message = await startedAd(player);
		const { failed, ok } = await race(8, () => deliver(message));
		expect(failed).toEqual([]);
		expect(ok.filter((result) => result === "paid")).toHaveLength(1);
		expect(ok.filter((result) => result === "repeat")).toHaveLength(7);
		expect(await adPay(player.oid)).toEqual(ONE_AD);
	});

	test("an unknown ad, or the ad of another player, pays nobody", async () => {
		const [owner, other] = [await makeViewer(), await makeViewer()];
		const message = await startedAd(owner);
		expect(await deliver({ ...message, userId: other.userId })).toBe("refused");
		expect(await deliver({ ...message, viewId: "0".repeat(24) })).toBe(
			"refused"
		);
		expect(await adPay(owner.oid)).toEqual(NOTHING);
		expect(await adPay(other.oid)).toEqual(NOTHING);
	});
});

describe("a payment the ad company takes back", () => {
	test("pays nothing for an open ad, which still pays with its own id", async () => {
		const player = await makeViewer();
		const message = await startedAd(player);
		const back = { ...message, transactionId: `r-${message.transactionId}` };
		expect(await deliver(back)).toBe("refused");
		expect(await adPay(player.oid)).toEqual(NOTHING);
		expect(await deliver(message)).toBe("paid");
		expect(await adPay(player.oid)).toEqual(ONE_AD);
	});
});

describe("the daily limit", () => {
	test("holds when more ads than it allows finish at once", async () => {
		const player = await makeViewer();
		const ads = REWARDED_ADS_PER_DAY + 3;
		const messages = await Promise.all(
			Array.from({ length: ads }, () => startedAd(player))
		);
		const { failed, ok } = await race(ads, (i) =>
			deliver(messages[i] as AdMessage)
		);
		expect(failed).toEqual([]);
		expect(ok.filter((result) => result === "paid")).toHaveLength(10);
		expect(ok.filter((result) => result === "refused")).toHaveLength(3);
		expect(await adPay(player.oid)).toEqual({
			entries: 10,
			gems: 100,
			paid: 10,
		});
		expect(
			await RewardedAdViewModel.countDocuments({
				refusedFor: "limit",
				userId: player.userId,
			})
		).toBe(3);
	});

	test("counts each player alone and starts again the next UTC day", async () => {
		const [player, other] = [await makeViewer(), await makeViewer()];
		const late = await startedAd(player);
		for (let i = 0; i < REWARDED_ADS_PER_DAY; i += 1) {
			// biome-ignore lint/performance/noAwaitInLoops: one ad after another
			expect(await deliver(await startedAd(player))).toBe("paid");
		}
		expect(await deliver(late)).toBe("refused");
		expect(await deliver(await startedAd(other))).toBe("paid");
		const tomorrow = after(13 * 60 * MINUTE);
		expect(await deliver(await startedAd(player, tomorrow), tomorrow)).toBe(
			"paid"
		);
		const entries = await ledgerOf(player.oid, "ads.rewarded");
		expect(entries).toHaveLength(REWARDED_ADS_PER_DAY + 1);
	});
});

describe("no gems for an ad", () => {
	test("when the player joined a server during it, and is still there", async () => {
		const player = await makeViewer();
		const message = await startedAd(player);
		await playOnServer(player.steamId, after(10_000));
		expect(await deliver(message, after(MINUTE))).toBe("refused");
		expect((await viewOf(message.viewId)).refusedFor).toBe("playing");
		expect(await adPay(player.oid)).toEqual(NOTHING);
	});

	test("when they joined and left again before the message came", async () => {
		const player = await makeViewer();
		const message = await startedAd(player);
		await playOnServer(player.steamId, after(5000), after(20_000));
		expect(await deliver(message, after(MINUTE))).toBe("refused");
		// Refused stays refused, also once they have left.
		expect(await deliver(message, after(2 * MINUTE))).toBe("refused");
		expect(await adPay(player.oid)).toEqual(NOTHING);
	});

	test("but playing before the ad does not count against it", async () => {
		const player = await makeViewer();
		await playOnServer(player.steamId, after(-60 * MINUTE), after(-MINUTE));
		expect(await deliver(await startedAd(player))).toBe("paid");
	});

	test("when they were banned during it", async () => {
		const player = await makeViewer();
		const message = await startedAd(player);
		await banPlayer(player.steamId);
		expect(await deliver(message)).toBe("refused");
		expect((await viewOf(message.viewId)).refusedFor).toBe("banned");
		expect(await adPay(player.oid)).toEqual(NOTHING);
	});

	test("when the message comes long after the start", async () => {
		const player = await makeViewer();
		const message = await startedAd(player, NOON);
		expect(await deliver(message, after(VIEW_LIFE_MS))).toBe("refused");
		expect((await viewOf(message.viewId)).refusedFor).toBe("expired");
		expect(await adPay(player.oid)).toEqual(NOTHING);
	});
});
