// The sums of the ad earnings page (titantf/titan#953). A missing number is
// never counted as 0: every sum also says on how many days it is missing, and
// money in different currencies is never added together.
import {
	AD_NUMBERS,
	AD_SOURCES,
	type AdEarningsRow,
	type AdMoney,
	type AdSource,
} from "@hype/contracts/ad-earnings";

export interface Total<T> {
	/** Days that have a row but not this number. */
	missing: number;
	/** Null when no row has it. */
	value: T | null;
}

export interface Totals {
	earned: Total<AdMoney[]>;
	opened: Total<number>;
	requests: Total<number>;
	shown: Total<number>;
}

/** One line of the table: a day, or the whole period when `day` is null. */
export interface EarningsLine extends Totals {
	day: string | null;
	key: string;
	payer: string | null;
	place: string;
	source: AdSource;
}

export const SOURCE_LABELS: Record<AdSource, string> = {
	home: "Sponsor line on the home page",
	line: "Sponsor line in game",
	message: "Sponsor line on the chat page",
	play: "Sponsor line on the server list",
	server: "Sponsored servers",
	sidebar: "Sponsor line in the sidebar",
	slot: "Ad slots",
};

type CountField = "opened" | "requests" | "shown";
type Field = "earned" | CountField;

const missingDays = (rows: readonly AdEarningsRow[], field: Field) =>
	new Set(rows.filter((row) => row[field] === null).map((row) => row.day)).size;

function countTotal(
	rows: readonly AdEarningsRow[],
	field: CountField
): Total<number> {
	let value: number | null = null;
	for (const row of rows) {
		const count = row[field];
		if (count !== null) {
			value = (value ?? 0) + count;
		}
	}
	return { missing: missingDays(rows, field), value };
}

function moneyTotal(rows: readonly AdEarningsRow[]): Total<AdMoney[]> {
	const sums = new Map<string, number>();
	let known = false;
	for (const { earned } of rows) {
		if (earned === null) {
			continue;
		}
		known = true;
		for (const { cents, currency } of earned) {
			sums.set(currency, (sums.get(currency) ?? 0) + cents);
		}
	}
	const value = [...sums]
		.map(([currency, cents]) => ({ cents, currency }))
		.sort((a, b) => a.currency.localeCompare(b.currency));
	return { missing: missingDays(rows, "earned"), value: known ? value : null };
}

export const totalsOf = (rows: readonly AdEarningsRow[]): Totals => ({
	earned: moneyTotal(rows),
	opened: countTotal(rows, "opened"),
	requests: countTotal(rows, "requests"),
	shown: countTotal(rows, "shown"),
});

/** The rows of one source and one place; "all" keeps every one. */
export const filterRows = <T extends { place: string; source: AdSource }>(
	rows: readonly T[],
	{ place, source }: { place: string; source: string }
): T[] =>
	rows.filter(
		(row) =>
			(place === "all" || row.place === place) &&
			(source === "all" || row.source === source)
	);

/** Rows of one source, place and network; apart per day unless `whole`. */
export function groupRows(
	rows: readonly AdEarningsRow[],
	whole: boolean
): { first: AdEarningsRow; key: string; rows: AdEarningsRow[] }[] {
	const groups = new Map<string, AdEarningsRow[]>();
	for (const row of rows) {
		const key = JSON.stringify([
			whole ? "" : row.day,
			row.source,
			row.place,
			row.payer,
		]);
		const group = groups.get(key);
		if (group) {
			group.push(row);
		} else {
			groups.set(key, [row]);
		}
	}
	const found = [...groups].flatMap(([key, group]) => {
		const [first] = group;
		return first ? [{ first, key, rows: group }] : [];
	});
	return whole
		? found.sort(
				(a, b) =>
					AD_SOURCES.indexOf(a.first.source) -
					AD_SOURCES.indexOf(b.first.source)
			)
		: found;
}

/** A line per day, or with `whole` one per source, place and network. */
export const earningsLines = (
	rows: readonly AdEarningsRow[],
	whole: boolean
): EarningsLine[] =>
	groupRows(rows, whole).map(({ first, key, rows: group }) => ({
		...totalsOf(group),
		day: whole ? null : first.day,
		key,
		payer: first.payer,
		place: first.place,
		source: first.source,
	}));

/** What stands in place of a number that is not there. */
export function missingText(source: AdSource, field: Field): string {
	if (field === "earned") {
		return "Not known";
	}
	if (field === "requests") {
		// Nobody is asked for a line of our own.
		return source === "slot" ? "Not known" : "Does not apply";
	}
	const origin = AD_NUMBERS[source][field];
	if (origin === "none") {
		return "Does not apply";
	}
	return origin === "uncounted" ? "Cannot be counted" : "Not known";
}
