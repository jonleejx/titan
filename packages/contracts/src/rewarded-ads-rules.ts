/**
 * Rewarded ads (`/bank/ads`, titantf/titan#678): what one finished ad pays, how
 * many count a day, and every error code with its status and the sentence the
 * player reads. Zod-free, for client bundles (the schemas are in
 * ./rewarded-ads.ts).
 */

/** Gems for one finished ad. */
export const REWARDED_AD_GEMS = 10;
/** Paid ads per player and UTC day. */
export const REWARDED_ADS_PER_DAY = 10;

/** Why a player cannot start an ad now, most lasting reason first. */
export const REWARDED_ADS_BLOCKS = [
	"age",
	"banned",
	"playing",
	"limit",
] as const;
export type RewardedAdsBlock = (typeof REWARDED_ADS_BLOCKS)[number];

/** Why a finished ad paid nothing. */
export const REWARDED_AD_REFUSALS = [
	"banned",
	"expired",
	"limit",
	"playing",
] as const;
export type RewardedAdRefusal = (typeof REWARDED_AD_REFUSALS)[number];

export interface RewardedAdsErrorDef {
	message: string;
	status: 403 | 404 | 409;
}

export const REWARDED_ADS_ERRORS = {
	AD_LIMIT: {
		message: `You have watched ${REWARDED_ADS_PER_DAY} ads today. Come back tomorrow.`,
		status: 409,
	},
	AD_ON_SERVER: {
		message: "You are on a server. Leave it first, then watch an ad.",
		status: 409,
	},
	AD_UNDER_18: {
		message: "Ads are not shown to players under 18.",
		status: 403,
	},
	AD_VIEW_NOT_FOUND: {
		message: "This ad is not one of yours.",
		status: 404,
	},
	BANNED: {
		message: "Your account is banned, so ads pay you nothing.",
		status: 403,
	},
	PROFILE_NOT_FOUND: {
		message: "Profile not found",
		status: 404,
	},
} as const satisfies Record<string, RewardedAdsErrorDef>;

export type RewardedAdsErrorCode = keyof typeof REWARDED_ADS_ERRORS;

/** The error a start answers with for each reason. */
export const REWARDED_ADS_BLOCK_ERRORS = {
	age: "AD_UNDER_18",
	banned: "BANNED",
	limit: "AD_LIMIT",
	playing: "AD_ON_SERVER",
} as const satisfies Record<RewardedAdsBlock, RewardedAdsErrorCode>;
