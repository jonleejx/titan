import { describe, expect, test } from "bun:test";

import { consentGiven, type TcfApi } from "./consent";

type Callback = Parameters<TcfApi>[2];

/** A consent banner that is told what to report. */
function banner() {
	let listener: Callback | null = null;
	const removed: (number | undefined)[] = [];
	const tcf: TcfApi = (command, _version, callback, listenerId) => {
		if (command === "addEventListener") {
			listener = callback;
		} else {
			removed.push(listenerId);
		}
	};
	const report = (...args: Parameters<Callback>) => listener?.(...args);
	return { removed, report, tcf };
}

/** Whether the promise has settled by now. */
async function settled(promise: Promise<void>): Promise<boolean> {
	const pending = Symbol("pending");
	return (await Promise.race([promise, Promise.resolve(pending)])) !== pending;
}

describe("the consent banner", () => {
	test("holds the ad until the player has answered", async () => {
		const { removed, report, tcf } = banner();
		const given = consentGiven(tcf);
		report(
			{ eventStatus: "cmpuishown", gdprApplies: true, listenerId: 7 },
			true
		);
		expect(await settled(given)).toBe(false);
		report(
			{ eventStatus: "useractioncomplete", gdprApplies: true, listenerId: 7 },
			true
		);
		await given;
		expect(removed).toEqual([7]);
	});

	test("goes on for an earlier answer, and where there is no question", async () => {
		for (const data of [
			{ eventStatus: "tcloaded", gdprApplies: true },
			{ gdprApplies: false },
		]) {
			const { report, tcf } = banner();
			const given = consentGiven(tcf);
			report(data, true);
			// biome-ignore lint/performance/noAwaitInLoops: one banner at a time
			await given;
		}
	});

	test("that fails lets no ad through", async () => {
		const { report, tcf } = banner();
		const given = consentGiven(tcf);
		report({}, false);
		await expect(given).rejects.toThrow("did not answer");
	});
});
