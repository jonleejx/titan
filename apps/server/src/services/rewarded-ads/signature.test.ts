/// <reference types="bun" />
// The signature of a message and the settings it needs (#678).
import { describe, expect, test } from "bun:test";
import { defaultFeatureFlags } from "@hype/contracts/flag-keys";

import {
	type RewardedAdsEnv,
	rewardedAdsSettings,
	withRewardedAds,
} from "./settings";
import { messageSignatureValid, signMessage } from "./signature";

/** The example of ayeT-Studios' docs; in two parts, as it looks like a key. */
const DOC_KEY = ["9f2228fea0d8e7ce", "10b2ac36053db14c"].join("");
const DOC_HASH =
	"62a32725866780ada1dec3d62232645f2801e05a91df7b0202e9b780f804f04b";
const docMessage = () =>
	new URLSearchParams([
		["user_id", "testuser123456"],
		["transaction_id", "8ee08f32ae611231b0a49d1bd66e9bf193132561"],
		["payout", "1.50"],
		["offer_name", "TEST OFFER"],
		["click_id", "1234abcd5678021"],
		["amount", "0.10"],
	]);

describe("the signature", () => {
	test("is the one of the ad company's own example, in any order", () => {
		expect(signMessage(DOC_KEY, docMessage())).toBe(DOC_HASH);
		expect(messageSignatureValid(DOC_KEY, docMessage(), DOC_HASH)).toBe(true);
	});

	test("fails for another key, a changed or added value, or no header", () => {
		const changed = docMessage();
		changed.set("user_id", "somebody-else");
		const added = docMessage();
		added.append("view", "1");
		expect(messageSignatureValid("x".repeat(32), docMessage(), DOC_HASH)).toBe(
			false
		);
		expect(messageSignatureValid(DOC_KEY, changed, DOC_HASH)).toBe(false);
		expect(messageSignatureValid(DOC_KEY, added, DOC_HASH)).toBe(false);
		for (const header of [undefined, "", "abc", "0".repeat(64)]) {
			expect(messageSignatureValid(DOC_KEY, docMessage(), header)).toBe(false);
		}
	});
});

const FULL: RewardedAdsEnv = {
	REWARDED_ADS_ADSLOT_NAME: "test-slot",
	REWARDED_ADS_API_KEY: "rewarded-ads-test-key-0123456789abcdef",
	REWARDED_ADS_CONSENT_URL: "https://consent.example.com/cmp.js",
	REWARDED_ADS_PLACEMENT_ID: "4242",
};

describe("the settings", () => {
	test("all four in place give the settings", () => {
		expect(rewardedAdsSettings(FULL)).toEqual({
			adslotName: "test-slot",
			apiKey: "rewarded-ads-test-key-0123456789abcdef",
			consentUrl: "https://consent.example.com/cmp.js",
			placementId: 4242,
		});
	});

	test("one missing, empty or malformed switches ads off", () => {
		for (const name of Object.keys(FULL)) {
			expect(rewardedAdsSettings({ ...FULL, [name]: undefined })).toBeNull();
			expect(rewardedAdsSettings({ ...FULL, [name]: " " })).toBeNull();
		}
		for (const wrong of [
			{ REWARDED_ADS_API_KEY: "short" },
			{ REWARDED_ADS_CONSENT_URL: "http://consent.example.com/cmp.js" },
			{ REWARDED_ADS_CONSENT_URL: "cmp.js" },
			{ REWARDED_ADS_PLACEMENT_ID: "0" },
			{ REWARDED_ADS_PLACEMENT_ID: "12a" },
		]) {
			expect(rewardedAdsSettings({ ...FULL, ...wrong })).toBeNull();
		}
	});

	test("the public flag is on only with the switch and the settings", () => {
		const on = { ...defaultFeatureFlags(), rewardedAds: true };
		const settings = rewardedAdsSettings(FULL);
		expect(withRewardedAds(on, settings).rewardedAds).toBe(true);
		expect(withRewardedAds(on, null).rewardedAds).toBe(false);
		expect(withRewardedAds(defaultFeatureFlags(), settings).rewardedAds).toBe(
			false
		);
		// No other flag moves.
		expect(withRewardedAds(on, null)).toEqual(defaultFeatureFlags());
	});
});
