// What the campaigns of the contracts hub hold is the same for every player:
// the packs, their steps, rewards, hosts and events. Each API process reads it
// on a timer and keeps it (../progression/hub/keep-hub.ts), so a page waits
// only for the player's own rows (#3182). What staff change shows at the next
// refresh.
import { mongoose } from "@hype/db";

import { readPacks } from "./hub";
import { keepPackReads } from "./pack-reads";
import { keepCategoriesAndPacks } from "./stored-packs";

/** No player has this id: the packs without anybody's progress. */
const NOBODY = new mongoose.Types.ObjectId("000000000000000000000000");

/** Reads the packs again and keeps them. */
export async function keepPacks(now = new Date()): Promise<void> {
	await keepCategoriesAndPacks(now);
	// The other reads learn from this one which ids to keep.
	await readPacks(NOBODY, now);
	await keepPackReads();
	// Works out the rules of the steps it just read, so no visitor waits for it.
	await readPacks(NOBODY, now);
}
