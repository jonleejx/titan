// Counts that take seconds, saved in the database next to the memory (#2032).
// The memory is gone at every release, and whoever opened the page first then
// waited for the whole count. Now the saved one answers and a new one is
// counted in the background.
import { SavedCountModel } from "@hype/db";
import { log } from "evlog";

import { errorMessage } from "../../lib/errors";
import { cached, holdStale, isHeld } from "./cache";

/** From this many owners on, counting an item's copies is slow (0.1 s and up). */
export const SLOW_COUNT_OWNERS = 20_000;

async function savedCount<T>(key: string): Promise<{ data: T } | null> {
	try {
		return await SavedCountModel.findById(key, { data: 1 }).lean<{ data: T }>();
	} catch (error) {
		log.warn({ action: "saved-count.read", error: errorMessage(error) });
		return null;
	}
}

/** Saves the count. The page still gets it when that fails. */
async function saveCount(key: string, data: unknown): Promise<void> {
	try {
		await SavedCountModel.updateOne(
			{ _id: key },
			{ $set: { data, savedAt: new Date() } },
			{ upsert: true }
		);
	} catch (error) {
		log.warn({ action: "saved-count.write", error: errorMessage(error) });
	}
}

/**
 * `cached` for a count that can take seconds. One that `isSlow` is saved, and
 * when the memory has none, the saved one answers while a new one is counted.
 * It can be as old as the last visit (a month at most), so only for numbers
 * that may be old, and never for what one player may see.
 */
export async function cachedAndSaved<T>(
	key: string,
	ttlMs: number,
	count: () => Promise<T>,
	staleMs: number,
	isSlow: (value: T) => boolean
): Promise<T> {
	if (!isHeld(key)) {
		const saved = await savedCount<T>(key);
		// Somebody else may have put it there meanwhile.
		if (saved && !isHeld(key)) {
			holdStale(key, saved.data, staleMs);
		}
	}
	return cached(
		key,
		ttlMs,
		async () => {
			const value = await count();
			if (isSlow(value)) {
				await saveCount(key, value);
			}
			return value;
		},
		staleMs
	);
}
