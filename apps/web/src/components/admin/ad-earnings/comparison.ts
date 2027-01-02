// The ad sources side by side on the ad earnings page (titantf/titan#953):
// what a network fills and what each source earns per 1,000 requests and per
// 1,000 times shown. A missing number is never 0, and money in different
// currencies is never added together.
import type {
	AdEarningsRow,
	AdMoney,
	AdSource,
} from "@hype/contracts/ad-earnings";

import { groupRows, totalsOf } from "./totals";

/** Days a result rests on: fewer than `of` when a number was missing. */
export interface Basis<T> {
	days: number;
	of: number;
	/** Null when no day has both numbers, or nothing to divide by. */
	value: T | null;
}

export interface ComparisonLine {
	earnedPerRequests: Basis<AdMoney[]>;
	earnedPerShown: Basis<AdMoney[]>;
	/** Share of the requests that showed an ad; 1 is all of them. */
	filled: Basis<number>;
	key: string;
	/** Share of the times shown that were opened. */
	openedShare: Basis<number>;
	payer: string | null;
	place: string;
	requests: number | null;
	source: AdSource;
}

type Field = "earned" | "opened" | "requests" | "shown";

const daysOf = (rows: readonly AdEarningsRow[]) =>
	new Set(rows.map(({ day }) => day)).size;

/** The rows that have both numbers, so neither side counts a day alone. */
const withBoth = (rows: readonly AdEarningsRow[], a: Field, b: Field) =>
	rows.filter((row) => row[a] !== null && row[b] !== null);

function share(
	rows: readonly AdEarningsRow[],
	part: "opened" | "shown",
	whole: "requests" | "shown"
): Basis<number> {
	const known = withBoth(rows, part, whole);
	const totals = totalsOf(known);
	const all = totals[whole].value;
	return {
		days: daysOf(known),
		of: daysOf(rows),
		value: all ? (totals[part].value ?? 0) / all : null,
	};
}

/**
 * Money per 1,000. A network reports money and counts for the same day, so
 * only days with both are used. A sponsor pays once for many days: its money
 * goes over every time the line was shown in the period.
 */
function per1000(
	rows: readonly AdEarningsRow[],
	source: AdSource,
	field: "requests" | "shown"
): Basis<AdMoney[]> {
	const known = source === "slot" ? withBoth(rows, "earned", field) : rows;
	const totals = totalsOf(known);
	const count = totals[field].value;
	const earned = totals.earned.value;
	return {
		days: daysOf(known),
		of: daysOf(rows),
		value:
			count && earned
				? earned.map(({ cents, currency }) => ({
						cents: (cents * 1000) / count,
						currency,
					}))
				: null,
	};
}

/**
 * A line per source, place and network. Sponsored servers are left out: they
 * are paid by the month and nothing is shown or asked for.
 */
export const comparisonLines = (
	rows: readonly AdEarningsRow[]
): ComparisonLine[] =>
	groupRows(
		rows.filter(({ source }) => source !== "server"),
		true
	).map(({ first, key, rows: group }) => ({
		earnedPerRequests: per1000(group, first.source, "requests"),
		earnedPerShown: per1000(group, first.source, "shown"),
		filled: share(group, "shown", "requests"),
		key,
		openedShare: share(group, "opened", "shown"),
		payer: first.payer,
		place: first.place,
		requests: totalsOf(group).requests.value,
		source: first.source,
	}));
