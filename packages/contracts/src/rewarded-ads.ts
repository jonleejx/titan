/**
 * Answers of `/api/rewarded-ads` (titantf/titan#678). The rules, limits and
 * errors are in ./rewarded-ads-rules.ts.
 */
import { z } from "zod";

import {
	REWARDED_AD_REFUSALS,
	REWARDED_ADS_BLOCKS,
} from "./rewarded-ads-rules";

/** `GET /api/rewarded-ads`: what the page shows before an ad. */
export const rewardedAdsStateSchema = z.object({
	/** Why no ad can start now, or null. */
	blocked: z.enum(REWARDED_ADS_BLOCKS).nullable(),
	/** The script that asks the player for their ad choices (TCF 2). */
	consentUrl: z.url(),
	/** Ads that paid today (UTC). */
	paidToday: z.int().nonnegative(),
	/** When the day's count starts again, ISO. */
	resetsAt: z.iso.datetime(),
});
export type RewardedAdsState = z.infer<typeof rewardedAdsStateSchema>;

/** `POST /api/rewarded-ads/views`: what the ad player needs for one ad. */
export const rewardedAdStartSchema = z.object({
	adslotName: z.string(),
	/** The player, as the ad company names them in its message to the server. */
	externalIdentifier: z.string(),
	id: z.string(),
	placementId: z.int().positive(),
});
export type RewardedAdStart = z.infer<typeof rewardedAdStartSchema>;

/**
 * `GET /api/rewarded-ads/views/:id`. `open` until the ad company's message is
 * in; only that message makes it `paid`.
 */
export const rewardedAdViewSchema = z.object({
	refusedFor: z.enum(REWARDED_AD_REFUSALS).nullable(),
	status: z.enum(["open", "paid", "refused"]),
});
export type RewardedAdViewStatus = z.infer<typeof rewardedAdViewSchema>;

/**
 * `GET /api/rewarded-ads/callback`: the parts of the ad company's message that
 * are read. It is signed over every part, known or not.
 */
export const rewardedAdMessageSchema = z.object({
	external_identifier: z.string().regex(/^[0-9a-f]{24}$/),
	transaction_id: z.string().min(1).max(200),
	view: z.string().regex(/^[0-9a-f]{24}$/),
});

/**
 * `repeat`: this ad or message was paid before. `refused`: it never pays. Both
 * answer 200, or the ad company sends the same message again.
 */
export const rewardedAdCallbackSchema = z.object({
	result: z.enum(["paid", "repeat", "refused"]),
});
export type RewardedAdCallback = z.infer<typeof rewardedAdCallbackSchema>;
