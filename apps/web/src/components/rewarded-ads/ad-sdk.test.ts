import { describe, expect, test } from "bun:test";

import { type AdSdk, NoAdError, playAd } from "./ad-sdk";

const START = {
	adslotName: "test-slot",
	externalIdentifier: "0123456789abcdef01234567",
	id: "76543210fedcba9876543210",
	placementId: 4242,
};

/** The ad company's player, with an ad or without, that ends as told. */
function player(ends: "complete" | "error" | "no-ad") {
	const calls: string[] = [];
	const sdk: AdSdk = {
		init: () => Promise.resolve(),
		playFullsizeAd: () => {
			calls.push("play");
			sdk.callbackPlaying?.();
			if (ends === "error") {
				sdk.callbackError?.("stopped");
			} else {
				sdk.callbackComplete?.();
			}
		},
		requestAd: (slot, onFill, onNoFill) => {
			calls.push(`request ${slot}`);
			if (ends === "no-ad") {
				onNoFill("no fill");
			} else {
				onFill();
			}
		},
		setCustomParameter: (name, value) => {
			calls.push(`${name}=${value}`);
		},
	};
	return { calls, sdk };
}

describe("playing an ad", () => {
	test("names the ad before it is asked for, then plays it to the end", async () => {
		const { calls, sdk } = player("complete");
		let playing = 0;
		await playAd(sdk, START, () => {
			playing += 1;
		});
		expect(calls).toEqual([
			`custom_1=${START.id}`,
			"request test-slot",
			"play",
		]);
		expect(playing).toBe(1);
	});

	test("says so when there is no ad, and plays nothing", async () => {
		const { calls, sdk } = player("no-ad");
		await expect(playAd(sdk, START, () => undefined)).rejects.toBeInstanceOf(
			NoAdError
		);
		expect(calls).not.toContain("play");
	});

	test("fails when the ad stops", async () => {
		const { sdk } = player("error");
		await expect(playAd(sdk, START, () => undefined)).rejects.toThrow(
			"The ad stopped"
		);
	});
});
