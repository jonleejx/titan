// When something is new, and to whom: the same for the marks of the website and
// the phone app (./registry.ts) and of Titan Desktop
// (apps/desktop/src/lib/setting-dates.ts). Free of dates and of React. The rule
// is in ../new-marks.ts, for the settings menu in game too.

import { isNewSince, settingMarkId } from "../new-marks";

/**
 * Whether what went live on the day `since` (UTC) is new at `now` for a viewer
 * who is here since `start`.
 */
export const isNewAt = (since: string, start: number, now: number): boolean =>
	isNewSince(since, start, now);

/**
 * The id a settings row's mark is saved under, from the id of the row's
 * element. The launcher uses it for the rows it shares with the website, so
 * one that was seen in either place is seen in both.
 */
export const rowId = (anchor: string): string =>
	settingMarkId(anchor.replace("setting-", ""));
