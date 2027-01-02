/// <reference types="bun" />
// What a player sees and may start (#678): the reasons no ad starts, in order,
// and that nobody reads the ad of somebody else.
import { describe, expect, setDefaultTimeout, test } from "bun:test";
import { REWARDED_ADS_PER_DAY } from "@hype/contracts/rewarded-ads-rules";
import { RewardedAdDayModel, RewardedAdViewModel } from "@hype/db";

import { setupTestDb } from "../commerce/test-helpers";
import { RewardedAdsError } from "./errors";
import {
	after,
	banPlayer,
	deliver,
	makeViewer,
	NOON,
	playOnServer,
	startedAd,
	TEST_SETTINGS,
} from "./testing";
import {
	type AdPlayer,
	rewardedAdsState,
	rewardedAdView,
	startRewardedAd,
} from "./views";

setDefaultTimeout(60_000);
setupTestDb("rewarded-ads-views");

const startCode = async (player: AdPlayer) => {
	try {
		await startRewardedAd(player, TEST_SETTINGS, NOON);
		return null;
	} catch (error) {
		return error instanceof RewardedAdsError ? error.code : String(error);
	}
};
const blockOf = async (player: AdPlayer) =>
	(await rewardedAdsState(player, TEST_SETTINGS, NOON)).blocked;

describe("starting an ad", () => {
	test("gives the ad player what it needs, and never the key", async () => {
		const player = await makeViewer();
		const start = await startRewardedAd(player, TEST_SETTINGS, NOON);
		expect(start).toEqual({
			adslotName: TEST_SETTINGS.adslotName,
			externalIdentifier: player.userId,
			id: start.id,
			placementId: TEST_SETTINGS.placementId,
		});
		const state = await rewardedAdsState(player, TEST_SETTINGS, NOON);
		expect(state).toEqual({
			blocked: null,
			consentUrl: TEST_SETTINGS.consentUrl,
			paidToday: 0,
			resetsAt: "2037-01-03T00:00:00.000Z",
		});
	});

	test("is refused on a server, and open again after leaving it", async () => {
		const player = await makeViewer();
		const session = await playOnServer(player.steamId, after(-60_000));
		expect(await blockOf(player)).toBe("playing");
		expect(await startCode(player)).toBe("AD_ON_SERVER");
		expect(
			await RewardedAdViewModel.countDocuments({ userId: player.userId })
		).toBe(0);
		await session.updateOne({ $set: { endedAt: after(-1000) } });
		expect(await startCode(player)).toBeNull();
	});

	test("is refused under 18 and while banned", async () => {
		const minor = await makeViewer({ minor: true });
		expect(await blockOf(minor)).toBe("age");
		expect(await startCode(minor)).toBe("AD_UNDER_18");
		const banned = await makeViewer();
		await banPlayer(banned.steamId);
		expect(await blockOf(banned)).toBe("banned");
		expect(await startCode(banned)).toBe("BANNED");
	});

	test("is refused once today's ads are used up", async () => {
		const player = await makeViewer();
		expect(await deliver(await startedAd(player))).toBe("paid");
		expect(
			(await rewardedAdsState(player, TEST_SETTINGS, NOON)).paidToday
		).toBe(1);
		await RewardedAdDayModel.updateOne(
			{ userId: player.userId },
			{ $set: { paid: REWARDED_ADS_PER_DAY } }
		);
		expect(await blockOf(player)).toBe("limit");
		expect(await startCode(player)).toBe("AD_LIMIT");
	});
});

describe("what became of an ad", () => {
	test("is open, then paid, and only its player reads it", async () => {
		const [player, other] = [await makeViewer(), await makeViewer()];
		const message = await startedAd(player);
		const read = () => rewardedAdView(player, message.viewId);
		expect(await read()).toEqual({ refusedFor: null, status: "open" });
		await deliver(message);
		expect(await read()).toEqual({ refusedFor: null, status: "paid" });
		await expect(rewardedAdView(other, message.viewId)).rejects.toMatchObject({
			code: "AD_VIEW_NOT_FOUND",
		});
	});

	test("says why it paid nothing", async () => {
		const player = await makeViewer();
		const message = await startedAd(player);
		await playOnServer(player.steamId, after(1000));
		await deliver(message);
		expect(await rewardedAdView(player, message.viewId)).toEqual({
			refusedFor: "playing",
			status: "refused",
		});
	});
});
