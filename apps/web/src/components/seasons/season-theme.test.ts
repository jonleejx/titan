import { describe, expect, test } from "bun:test";

import { crateArt } from "@/components/holiday/crate-art";
import {
	seasonColor,
	seasonMonth,
	seasonYear,
} from "@/components/seasons/season-look";
import {
	isChristmasSeason,
	seasonDress,
	seasonTheme,
	XMAS_PALETTE,
} from "@/components/seasons/season-theme";

const at = (iso: string, number = 5, name = `Season ${number}`) => ({
	name,
	number,
	startsAt: iso,
});

describe("seasonDress (#6997)", () => {
	const season1 = at("2026-12-01T00:00:00.000Z", 1);
	const motifAt = (iso: string) => seasonDress(season1, Date.parse(iso)).motif;

	for (const year of [2026, 2027]) {
		test(`dressed from 1 December ${year} to 2 January, 16:00 UTC`, () => {
			expect(motifAt(`${year}-11-30T23:59:59.999Z`)).toBeNull();
			expect(motifAt(`${year}-12-01T00:00:00.000Z`)).toBe("xmas");
			expect(motifAt(`${year + 1}-01-02T15:59:59.999Z`)).toBe("xmas");
			expect(motifAt(`${year + 1}-01-02T16:00:00.000Z`)).toBeNull();
		});
	}

	test("after Christmas it has its month's title and colour", () => {
		const look = seasonDress(season1, Date.parse("2027-01-20T00:00:00.000Z"));
		expect(look.name).toBe("December");
		expect(look.color).toBe(seasonColor(season1));
		expect(look.palette).toBeNull();
	});
});

describe("seasonTheme", () => {
	test("Season 1 (December 2026) is the Christmas Season", () => {
		const theme = seasonTheme(at("2026-12-01T00:00:00.000Z", 1));
		expect(theme.motif).toBe("xmas");
		expect(theme.name).toBe("Christmas Season");
		expect(theme.palette).toBe(XMAS_PALETTE);
		expect(theme.color).toBe(XMAS_PALETTE.gold);
	});

	test("Season 1 stays Christmas even if it moves", () => {
		expect(seasonTheme(at("2027-01-01T00:00:00.000Z", 1)).motif).toBe("xmas");
	});

	test("any December season is Christmas", () => {
		expect(isChristmasSeason(at("2027-12-01T00:00:00.000Z", 13))).toBe(true);
		expect(seasonTheme(at("2027-12-01T00:00:00.000Z", 13)).name).toBe(
			"Christmas Season"
		);
	});

	test("a December start written a few hours early still counts", () => {
		// 1 Dec 00:00 in Singapore is 30 Nov 16:00 UTC.
		expect(isChristmasSeason(at("2027-11-30T16:00:00.000Z", 13))).toBe(true);
	});

	test("a season that starts on the last evening of a month is the next month's", () => {
		// Season 1 ends 28 Feb 2027, 23:59 in Singapore; Season 2 runs to 1 April.
		const march = at("2027-02-28T15:59:00.000Z", 2);
		expect(seasonTheme(march).name).toBe("March");
		expect(seasonMonth(march)).toBe("Mar 2027");
		expect(seasonColor(march)).toBe(
			seasonColor(at("2027-03-01T00:00:00.000Z", 2))
		);
		expect(seasonYear(at("2027-12-31T15:59:00.000Z", 14))).toBe("2028");
	});

	test("other months keep their gradient spot and month title", () => {
		const nov = at("2027-11-01T00:00:00.000Z", 12);
		const theme = seasonTheme(nov);
		expect(theme.motif).toBeNull();
		expect(theme.palette).toBeNull();
		expect(theme.name).toBe("November");
		expect(theme.color).toBe(seasonColor(nov));
		expect(seasonTheme(at("2028-01-01T00:00:00.000Z", 14)).motif).toBeNull();
	});

	test("a season with a name of its own keeps it", () => {
		expect(
			seasonTheme(at("2027-12-01T00:00:00.000Z", 13, "Frostbite Cup")).name
		).toBe("Frostbite Cup");
		expect(
			seasonTheme(at("2027-06-01T00:00:00.000Z", 7, "Summer Slam")).name
		).toBe("Summer Slam");
	});

	test("works without a name and with a bad date", () => {
		expect(
			seasonTheme({ number: 13, startsAt: "2027-12-01T00:00:00.000Z" }).name
		).toBe("Christmas Season");
		expect(seasonTheme({ number: 4, startsAt: "nope" }).motif).toBeNull();
		expect(seasonTheme({ number: 4, startsAt: "nope" }).name).toBe("Season 4");
	});
});

describe("crateArt", () => {
	test("festive names are always gift wrapped", () => {
		expect(crateArt("Christmas Crate")).toBe("xmas");
		expect(crateArt("Holiday Chest 2026")).toBe("xmas");
		expect(crateArt("winter supply crate")).toBe("xmas");
		expect(crateArt("Xmas Box")).toBe("xmas");
	});

	test("plain crates only during the holidays", () => {
		expect(crateArt("your chest")).toBeNull();
		expect(crateArt("3 chests")).toBeNull();
		expect(crateArt(null)).toBeNull();
		expect(crateArt("your chest", { holiday: true })).toBe("xmas");
		expect(crateArt(undefined, { holiday: true })).toBe("xmas");
	});

	test("another season's crate keeps its look, even in December", () => {
		expect(crateArt("Halloween Crate", { holiday: true })).toBeNull();
		expect(crateArt("Summer Chest", { holiday: true })).toBeNull();
	});

	test("words inside other words do not count", () => {
		expect(crateArt("Wintergreen Mint Crate")).toBeNull();
	});
});
