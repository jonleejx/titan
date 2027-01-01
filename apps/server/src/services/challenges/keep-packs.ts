// What the campaigns of the contracts hub hold is the same for every player:
// the packs, their steps, rewards, hosts and events. Each API process reads it
// on a timer and keeps it, so a page waits only for the player's own rows
// (#3182). What staff change shows at the next refresh.
import { mongoose } from "@hype/db";
import { log } from "evlog";

import { readPacks } from "./hub";
import { keepPackReads } from "./pack-reads";
import { keepCategoriesAndPacks } from "./stored-packs";

/** How long a change by staff can take to show, at most. */
export const REFRESH_MS = 30_000;

/** No player has this id: the packs without anybody's progress. */
const NOBODY = new mongoose.Types.ObjectId("000000000000000000000000");

/** Reads the packs again and keeps them. */
export async function keepPacks(now = new Date()): Promise<void> {
	await keepCategoriesAndPacks(now);
	// The other reads learn from this one which ids to keep.
	await readPacks(NOBODY, now);
	await keepPackReads();
}

// `bun --hot` evaluates this module again: one timer per process.
const registry = globalThis as {
	__hypeKeepPacks?: ReturnType<typeof setInterval>;
};

/** Keeps the packs from now on, until the process ends. */
export function startKeepingPacks(): void {
	let running = false;
	const refresh = async () => {
		if (running) {
			return;
		}
		running = true;
		try {
			await keepPacks();
		} catch (error) {
			// The old rows serve a little longer, then each request reads again.
			log.error({
				action: "packs.keep_failed",
				error: error instanceof Error ? error.message : String(error),
			});
		}
		running = false;
	};
	clearInterval(registry.__hypeKeepPacks);
	registry.__hypeKeepPacks = setInterval(refresh, REFRESH_MS);
	registry.__hypeKeepPacks.unref();
	refresh().catch(() => undefined);
}
