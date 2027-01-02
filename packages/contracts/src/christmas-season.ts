/**
 * Christmas on Titan: one date for the site, the game servers and the
 * launcher (titantf/titan#6997). It starts on 1 December at 00:00 UTC and ends
 * on 2 January at 16:00 UTC, together with New Year, every year without a
 * release. Everything that shows Christmas asks this file. Zod free and
 * without imports, so every page and the launcher can use it.
 *
 * `activeHolidays` in @hype/game-contract has the same end written out (that
 * package depends on zod only); a server test compares the two.
 */

/** A moment of a year, UTC. Months count from 0, as `Date` does. */
export type YearMoment = readonly [month: number, day: number, hour: number];

/** The first moment of Christmas. */
export const CHRISTMAS_START: YearMoment = [11, 1, 0];
/** The first moment after Christmas, in the next year. */
export const CHRISTMAS_END: YearMoment = [0, 2, 16];

export interface ChristmasSeason {
	/** First moment of the season (ms). */
	from: number;
	/** First moment after it (ms). */
	until: number;
	/** The year of its December. */
	year: number;
}

/** The Christmas that starts in December of `year`. */
export const christmasSeason = (year: number): ChristmasSeason => ({
	from: Date.UTC(year, ...CHRISTMAS_START),
	until: Date.UTC(year + 1, ...CHRISTMAS_END),
	year,
});

/** The Christmas that is on at `now` (ms), or the last one that was. */
export function latestChristmas(now: number): ChristmasSeason {
	const season = christmasSeason(new Date(now).getUTCFullYear());
	return now >= season.from ? season : christmasSeason(season.year - 1);
}

/** Whether it is Christmas at `now` (ms). An invalid time is not. */
export const christmasAt = (now: number): boolean =>
	now < latestChristmas(now).until;
