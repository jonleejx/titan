import { DomainError } from "@hype/contracts/errors";
import {
	REWARDED_ADS_ERRORS,
	type RewardedAdsErrorCode,
} from "@hype/contracts/rewarded-ads-rules";

/**
 * Domain error of rewarded ads. Codes, statuses and texts come from the one
 * table in @hype/contracts/rewarded-ads-rules. The global `onError` renders it.
 */
export class RewardedAdsError extends DomainError {
	declare readonly code: RewardedAdsErrorCode;
	declare readonly status: 403 | 404 | 409;

	constructor(code: RewardedAdsErrorCode) {
		const def = REWARDED_ADS_ERRORS[code];
		super(def.status, code, def.message);
		this.name = "RewardedAdsError";
	}
}

/** `{ status, code }` pairs for `describe({ errors })`. */
export const rewardedAdsErrorDocs = (
	...codes: RewardedAdsErrorCode[]
): { code: string; status: number }[] =>
	codes.map((code) => ({ code, status: REWARDED_ADS_ERRORS[code].status }));
