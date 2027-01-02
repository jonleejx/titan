// The player's ad choices (TCF 2), asked by the consent banner of the
// REWARDED_ADS_CONSENT_URL script. It loads on /bank/ads only, when the player
// presses the button, and no ad is asked for before they have answered.
import { loadScript } from "./load-script";

/** The parts of the IAB's `tcData` that are read. */
interface TcData {
	eventStatus?: string;
	gdprApplies?: boolean;
	listenerId?: number;
}

export type TcfApi = (
	command: "addEventListener" | "removeEventListener",
	version: 2,
	callback: (data: TcData, success: boolean) => void,
	listenerId?: number
) => void;

declare global {
	interface Window {
		__tcfapi?: TcfApi;
	}
}

/** Answered now, answered on an earlier visit, or no question to ask here. */
const ANSWERED = new Set(["tcloaded", "useractioncomplete"]);
const answered = (data: TcData) =>
	data.gdprApplies === false || ANSWERED.has(data.eventStatus ?? "");

const API_WAIT_MS = 10_000;
const API_POLL_MS = 100;

/** Resolves once the player has answered the banner. */
export function consentGiven(tcf: TcfApi): Promise<void> {
	return new Promise((resolve, reject) => {
		tcf("addEventListener", 2, (data, success) => {
			if (!success) {
				reject(new Error("The consent banner did not answer"));
				return;
			}
			if (!answered(data)) {
				return;
			}
			if (data.listenerId !== undefined) {
				tcf("removeEventListener", 2, () => undefined, data.listenerId);
			}
			resolve();
		});
	});
}

/** The banner sets its API up a moment after its script has loaded. */
function tcfApi(): Promise<TcfApi> {
	return new Promise((resolve, reject) => {
		const until = Date.now() + API_WAIT_MS;
		const look = () => {
			if (window.__tcfapi) {
				resolve(window.__tcfapi);
			} else if (Date.now() >= until) {
				reject(new Error("The consent banner did not start"));
			} else {
				setTimeout(look, API_POLL_MS);
			}
		};
		look();
	});
}

/** Shows the banner if it has a question, and waits for the answer. */
export async function askAdConsent(consentUrl: string): Promise<void> {
	await loadScript(consentUrl);
	await consentGiven(await tcfApi());
}
