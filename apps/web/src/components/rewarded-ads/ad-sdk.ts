// ayeT-Studios' Rewarded Video player for HTML5 (docs.ayetstudios.com). It
// shows the ad over the page. Nothing it says here pays: the gems come with
// their server's signed message (apps/server services/rewarded-ads).
import type { RewardedAdStart } from "@hype/contracts/rewarded-ads";

import { loadScript } from "./load-script";

const SDK_URL = "https://cdn.ayet.io/offerwall/js/ayetvideosdk.min.js";

/** The parts of their player that are used. Callbacks are set on the object. */
export interface AdSdk {
	/** The ad ended and the player closed. */
	callbackComplete?: () => void;
	callbackError?: (error: unknown) => void;
	callbackPlaying?: () => void;
	init: (placementId: number, externalIdentifier: string) => Promise<unknown>;
	playFullsizeAd: () => void;
	requestAd: (
		adslotName: string,
		onFill: () => void,
		onNoFill: (message: unknown) => void
	) => void;
	setCustomParameter: (name: "custom_1", value: string) => void;
}

/** What their script defines. */
declare const AyetVideoSdk: AdSdk | undefined;

/** The ad company has no ad for this player now. */
export class NoAdError extends Error {
	constructor() {
		super("There is no ad for you right now. Try again later.");
		this.name = "NoAdError";
	}
}

/** Plays the ad that `start` names, and resolves when it has closed. */
export async function playAd(
	sdk: AdSdk,
	start: RewardedAdStart,
	onPlaying: () => void
): Promise<void> {
	// Comes back in their message, so the server knows which ad was watched.
	sdk.setCustomParameter("custom_1", start.id);
	await new Promise<void>((resolve, reject) => {
		sdk.requestAd(start.adslotName, resolve, () => reject(new NoAdError()));
	});
	await new Promise<void>((resolve, reject) => {
		sdk.callbackPlaying = onPlaying;
		sdk.callbackComplete = resolve;
		sdk.callbackError = () =>
			reject(new Error("The ad stopped. It paid nothing."));
		sdk.playFullsizeAd();
	});
}

let ready: Promise<AdSdk> | null = null;

async function setUp(start: RewardedAdStart): Promise<AdSdk> {
	await loadScript(SDK_URL);
	if (typeof AyetVideoSdk === "undefined") {
		throw new Error("The ad player did not start");
	}
	await AyetVideoSdk.init(start.placementId, start.externalIdentifier);
	return AyetVideoSdk;
}

/** Their player, set up once for this document. */
export async function adSdk(start: RewardedAdStart): Promise<AdSdk> {
	ready ??= setUp(start);
	try {
		return await ready;
	} catch (error) {
		ready = null;
		throw error;
	}
}
