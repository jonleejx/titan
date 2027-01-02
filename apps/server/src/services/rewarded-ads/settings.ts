// The settings of rewarded ads (titantf/titan#678), from ayeT-Studios'
// publisher dashboard. All four or nothing: with one missing or malformed the
// routes answer 404 and the site shows no page and no link, whatever the
// `rewardedAds` switch says.
//
// The callback address to enter at their placement, exactly so, in one line.
// `view` is the ad: without it nothing is paid, and the log says
// `rewarded-ads.bad-callback-address`. More fields are not needed.
//   https://titan.tf/api/rewarded-ads/callback
//     ?transaction_id={transaction_id}
//     &external_identifier={external_identifier}
//     &view={custom_1}
import type { FeatureFlags } from "@hype/contracts/flag-keys";

import { ENV } from "../../env.server";

export interface RewardedAdsSettings {
	/** Name of the rewarded video ad slot. */
	adslotName: string;
	/** The publisher API key: it signs the messages. Never leaves the server. */
	apiKey: string;
	/** The script of the TCF 2 consent banner. */
	consentUrl: string;
	placementId: number;
}

/** The settings as the environment holds them. */
export interface RewardedAdsEnv {
	REWARDED_ADS_ADSLOT_NAME?: string;
	REWARDED_ADS_API_KEY?: string;
	REWARDED_ADS_CONSENT_URL?: string;
	REWARDED_ADS_PLACEMENT_ID?: string;
}

/** Shorter keys are refused: nobody may guess what signs a payment. */
export const API_KEY_MIN_LENGTH = 32;
const PLACEMENT_RE = /^[1-9]\d{0,9}$/;

const isHttps = (url: string): boolean =>
	URL.canParse(url) && new URL(url).protocol === "https:";

/** All settings, or null when ads cannot run. */
export function rewardedAdsSettings(
	env: RewardedAdsEnv = ENV
): RewardedAdsSettings | null {
	const adslotName = env.REWARDED_ADS_ADSLOT_NAME?.trim() ?? "";
	const apiKey = env.REWARDED_ADS_API_KEY?.trim() ?? "";
	const consentUrl = env.REWARDED_ADS_CONSENT_URL?.trim() ?? "";
	const placement = env.REWARDED_ADS_PLACEMENT_ID?.trim() ?? "";
	const complete =
		adslotName !== "" &&
		apiKey.length >= API_KEY_MIN_LENGTH &&
		isHttps(consentUrl) &&
		PLACEMENT_RE.test(placement);
	return complete
		? { adslotName, apiKey, consentUrl, placementId: Number(placement) }
		: null;
}

/**
 * The flags as the public reads them: rewarded ads count as on only while
 * their settings are complete, so every page and link follows one answer.
 */
export const withRewardedAds = (
	flags: FeatureFlags,
	settings = rewardedAdsSettings()
): FeatureFlags => ({
	...flags,
	rewardedAds: flags.rewardedAds && settings !== null,
});
