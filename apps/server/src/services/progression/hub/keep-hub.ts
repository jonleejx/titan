// What the contracts hub shows to everybody alike, read on a timer and kept in
// memory, so a page waits only for the player's own rows (#3182): the campaign
// packs, the open group contracts and the texts of the law modules. What staff
// change shows at the next refresh.
import { log } from "evlog";

import { keepPacks } from "../../challenges/keep-packs";
import { keepOpenGroups } from "./hub-groups";
import { keepModuleTexts } from "./hub-parts";

/** How long a change by staff can take to show, at most. */
const REFRESH_MS = 30_000;

/** Reads all of it again and keeps it. */
export async function keepHub(now = new Date()): Promise<void> {
	await Promise.all([keepPacks(now), keepOpenGroups(now), keepModuleTexts()]);
}

// `bun --hot` evaluates this module again: one timer per process.
const registry = globalThis as {
	__hypeKeepHub?: ReturnType<typeof setInterval>;
};

/** Keeps them from now on, until the process ends. */
export function startKeepingHub(): void {
	let running = false;
	const refresh = async () => {
		if (running) {
			return;
		}
		running = true;
		try {
			await keepHub();
		} catch (error) {
			// The old rows serve a little longer, then each request reads again.
			log.error({
				action: "contracts_hub.keep_failed",
				error: error instanceof Error ? error.message : String(error),
			});
		}
		running = false;
	};
	clearInterval(registry.__hypeKeepHub);
	registry.__hypeKeepHub = setInterval(refresh, REFRESH_MS);
	registry.__hypeKeepHub.unref();
	refresh().catch(() => undefined);
}
