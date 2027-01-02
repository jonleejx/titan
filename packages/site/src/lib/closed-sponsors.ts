// Which sponsor lines a player closed (titantf/titan#99, #953): one cookie for
// every place a line shows in, so the server leaves a closed line out of the
// first HTML and the page does not jump after load. Pure; the hook is
// components/sponsor/use-sponsor-line.ts.
import type { SponsorLine } from "@hype/contracts/sponsor-lines";

/** The chat page was the first place that had a line: the name stays. */
export const CLOSED_SPONSORS_COOKIE = "titan-chat-sponsor";

const MAX_AGE = 60 * 60 * 24 * 365;
/** Old lines end, so only the last few closed ones matter. */
const MAX_CLOSED = 10;
const LINE_ID = /^[a-f0-9]{24}$/;

/** The closed lines' ids in a cookie value, oldest first. */
export const closedSponsorIds = (value: string | undefined): string[] =>
	(value ?? "")
		.split(".")
		.filter((id) => LINE_ID.test(id))
		.slice(-MAX_CLOSED);

/** The cookie's value in `document.cookie`. */
export function closedSponsorsIn(cookies: string): string | undefined {
	const start = `${CLOSED_SPONSORS_COOKIE}=`;
	return cookies
		.split(";")
		.map((part) => part.trim())
		.find((part) => part.startsWith(start))
		?.slice(start.length);
}

/** `line`, or null when the player closed it (`value` is the cookie's). */
export const openSponsorLine = (
	line: SponsorLine | null | undefined,
	value: string | undefined
): SponsorLine | null =>
	line && !closedSponsorIds(value).includes(line.id) ? line : null;

/** The cookie's value once the player closed `id` too. */
export const withClosedSponsor = (id: string, value?: string): string =>
	[...closedSponsorIds(value).filter((other) => other !== id), id]
		.slice(-MAX_CLOSED)
		.join(".");

/** What to write to `document.cookie` when the player closes `id`. */
export const closeSponsorCookie = (id: string, value?: string): string =>
	`${CLOSED_SPONSORS_COOKIE}=${withClosedSponsor(id, value)}; path=/; max-age=${MAX_AGE}; samesite=lax`;
