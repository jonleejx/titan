import type { ThreadListItem } from "./types";

/**
 * The feed with the threads that came in live on top, until the feed itself is
 * read again: from then on its own copy counts, with today's replies, title,
 * lock and place.
 */
export function withLiveThreads(
	fresh: readonly ThreadListItem[],
	loaded: readonly ThreadListItem[]
): ThreadListItem[] {
	const known = new Set(loaded.map((thread) => thread.id));
	return [...fresh.filter((thread) => !known.has(thread.id)), ...loaded];
}
