// When something is new, and to whom: the same for the website's marks
// (apps/web/src/lib/new-badges/registry.ts) and Titan Desktop's
// (apps/desktop/src/lib/setting-dates.ts). Free of dates and of React.

/** How long something is new. */
const NEW_FOR_DAYS = 30;
const NEW_FOR_MS = NEW_FOR_DAYS * 24 * 60 * 60 * 1000;

/**
 * Whether what went live on the day `since` (UTC) is new at `now` for a viewer
 * who is here since `start`: at most 30 days old, and from a later day than
 * their first one, so a new account starts without any.
 */
export function isNewAt(since: string, start: number, now: number): boolean {
	const live = Date.parse(since);
	return live > start && live <= now && now - live < NEW_FOR_MS;
}

/**
 * The id a settings row's mark is saved under, from the id of the row's
 * element. The launcher uses it for the rows it shares with the website, so
 * one that was seen in either place is seen in both.
 */
export const rowId = (anchor: string): string =>
	`s-${anchor.replace("setting-", "").toLowerCase()}`;
