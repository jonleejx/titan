// The player's side of rewarded ads (titantf/titan#678): what the page shows,
// starting an ad, and what became of one. Nothing here pays; ./settle.ts does,
// on the ad company's signed message.
import { dayKey, nextResetAt } from "@hype/contracts/daily-games/week";
import type {
	RewardedAdStart,
	RewardedAdsState,
	RewardedAdViewStatus,
} from "@hype/contracts/rewarded-ads";
import {
	REWARDED_ADS_BLOCK_ERRORS,
	REWARDED_ADS_PER_DAY,
	type RewardedAdsBlock,
} from "@hype/contracts/rewarded-ads-rules";
import {
	GamePresenceModel,
	RewardedAdDayModel,
	RewardedAdViewModel,
} from "@hype/db";

import { getActiveBan } from "../core/bans";
import { RewardedAdsError } from "./errors";
import type { RewardedAdsSettings } from "./settings";

/** The signed-in player. */
export interface AdPlayer {
	/** They said they are under 18: the site shows them no ads (#953). */
	minor: boolean;
	steamId: string;
	userId: string;
}

/**
 * How long an ad can pay after its start. The ad company's message comes within
 * a minute and is sent again for about an hour when this server was away.
 */
export const VIEW_LIFE_MS = 3 * 60 * 60_000;

/** Ads that paid `userId` on the UTC day of `now`. */
async function paidOn(userId: string, now: Date): Promise<number> {
	const row = await RewardedAdDayModel.findOne(
		{ day: dayKey(now.getTime()), userId },
		{ paid: 1 }
	).lean<{ paid: number }>();
	return row?.paid ?? 0;
}

async function startCheck(
	player: AdPlayer,
	now: Date
): Promise<{ blocked: RewardedAdsBlock | null; paidToday: number }> {
	const [ban, playing, paidToday] = await Promise.all([
		getActiveBan(player.steamId, now),
		GamePresenceModel.exists({ endedAt: null, steamId: player.steamId }),
		paidOn(player.userId, now),
	]);
	const reasons: [RewardedAdsBlock, boolean][] = [
		["age", player.minor],
		["banned", Boolean(ban)],
		["playing", Boolean(playing)],
		["limit", paidToday >= REWARDED_ADS_PER_DAY],
	];
	const blocked = reasons.find(([, applies]) => applies)?.[0] ?? null;
	return { blocked, paidToday };
}

export async function rewardedAdsState(
	player: AdPlayer,
	settings: RewardedAdsSettings,
	now = new Date()
): Promise<RewardedAdsState> {
	return {
		...(await startCheck(player, now)),
		consentUrl: settings.consentUrl,
		resetsAt: new Date(nextResetAt(now.getTime())).toISOString(),
	};
}

/** Starts one ad. Throws the reason when the player cannot watch one now. */
export async function startRewardedAd(
	player: AdPlayer,
	settings: RewardedAdsSettings,
	now = new Date()
): Promise<RewardedAdStart> {
	const { blocked } = await startCheck(player, now);
	if (blocked) {
		throw new RewardedAdsError(REWARDED_ADS_BLOCK_ERRORS[blocked]);
	}
	const view = await RewardedAdViewModel.create({
		expiresAt: new Date(now.getTime() + VIEW_LIFE_MS),
		startedAt: now,
		steamId: player.steamId,
		userId: player.userId,
	});
	return {
		adslotName: settings.adslotName,
		externalIdentifier: player.userId,
		id: String(view._id),
		placementId: settings.placementId,
	};
}

/** What became of an ad of this player. */
export async function rewardedAdView(
	player: Pick<AdPlayer, "userId">,
	id: string
): Promise<RewardedAdViewStatus> {
	const view = await RewardedAdViewModel.findOne(
		{ _id: id, userId: player.userId },
		{ refusedFor: 1, status: 1 }
	).lean<RewardedAdViewStatus>();
	if (!view) {
		throw new RewardedAdsError("AD_VIEW_NOT_FOUND");
	}
	return { refusedFor: view.refusedFor ?? null, status: view.status };
}
