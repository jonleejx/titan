// Money helpers without zod, for client bundles (`@hype/contracts/commerce`
// re-exports them next to its schemas).

const DOLLAR_NOISE = /[$\s]/g;
/** "1250", "12.5", and "12,50" from a keypad that only has a comma. */
const PLAIN_AMOUNT = /^(\d+)(?:[.,](\d{1,2}))?$/;
/** "1,000" and "1,000.25": commas between groups of three digits. */
const GROUPED_AMOUNT = /^([1-9]\d{0,2}(?:,\d{3})+)(?:\.(\d{1,2}))?$/;
const COMMAS = /,/g;

/**
 * Parse a user-typed dollar amount ("12", "12.5", "$1,000.25") to integer
 * cents, or null when it is not a positive amount with at most 2 decimals.
 */
export function dollarsToCents(input: string): number | null {
	const cents = dollarInputToCents(input);
	return cents !== null && cents > 0 ? cents : null;
}

/**
 * The one dollar-input grammar (zero allowed): a number with at most 2
 * decimals, or a string of digits with an optional 1-2 digit fraction ("$"
 * ignored). A comma separates thousands ("1,000") or, before one or two last
 * digits, the cents ("12,50" is 12.50, never 1,250); any other comma is
 * refused. No exponents, hex, signs or silent rounding.
 */
export function dollarInputToCents(input: string | number): number | null {
	if (typeof input === "number") {
		if (!Number.isFinite(input) || input < 0) {
			return null;
		}
		const cents = Math.round(input * 100);
		// 12.345 is rejected, not rounded (float noise like 0.1 + 0.2 is fine).
		if (Math.abs(cents - input * 100) > 1e-6 || !Number.isSafeInteger(cents)) {
			return null;
		}
		return cents;
	}
	const cleaned = input.trim().replace(DOLLAR_NOISE, "");
	const match = PLAIN_AMOUNT.exec(cleaned) ?? GROUPED_AMOUNT.exec(cleaned);
	if (!match) {
		return null;
	}
	const [, whole = "0", frac = ""] = match;
	const cents =
		Number(whole.replace(COMMAS, "")) * 100 + Number(frac.padEnd(2, "0"));
	return Number.isSafeInteger(cents) ? cents : null;
}

/** Gem → USD display equivalent (legacy gems.php): gems / 100 / 10 × 0.04. */
export const gemsToUsd = (gems: number): number => (gems / 100 / 10) * 0.04;
