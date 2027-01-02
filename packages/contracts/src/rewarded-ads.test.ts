import { describe, expect, test } from "bun:test";

import { FEATURE_FLAG_DEFAULTS } from "./flag-keys";
import { LEDGER_REASONS } from "./ledger";
import { rewardedAdMessageSchema } from "./rewarded-ads";
import {
	REWARDED_AD_GEMS,
	REWARDED_ADS_BLOCK_ERRORS,
	REWARDED_ADS_BLOCKS,
	REWARDED_ADS_ERRORS,
	REWARDED_ADS_PER_DAY,
} from "./rewarded-ads-rules";

const MESSAGE = {
	external_identifier: "a".repeat(24),
	transaction_id: "8ee08f32ae61",
	view: "b".repeat(24),
};

describe("rewarded ads", () => {
	test("10 gems an ad, 10 ads a day, off by default", () => {
		expect([REWARDED_AD_GEMS, REWARDED_ADS_PER_DAY]).toEqual([10, 10]);
		expect(FEATURE_FLAG_DEFAULTS.rewardedAds).toBe(false);
		expect(LEDGER_REASONS["ads.rewarded"]).toEqual({
			group: "rewards",
			text: "Watched an ad",
		});
	});

	test("every reason not to start has an error the player can read", () => {
		for (const reason of REWARDED_ADS_BLOCKS) {
			const { message } =
				REWARDED_ADS_ERRORS[REWARDED_ADS_BLOCK_ERRORS[reason]];
			expect(message).toEndWith(".");
		}
	});

	test("a message names the player, the ad and the transaction", () => {
		expect(rewardedAdMessageSchema.safeParse(MESSAGE).success).toBe(true);
		for (const broken of [
			{ ...MESSAGE, external_identifier: "{external_identifier}" },
			{ ...MESSAGE, transaction_id: "" },
			{ ...MESSAGE, view: undefined },
		]) {
			expect(rewardedAdMessageSchema.safeParse(broken).success).toBe(false);
		}
	});
});
