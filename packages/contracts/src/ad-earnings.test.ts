import { describe, expect, test } from "bun:test";

import {
	type AdFigureInput,
	adFigureInputSchema,
	adPlaceFits,
	isAdDay,
} from "./ad-earnings";

const SERVER = "a".repeat(24);
const figure: AdFigureInput = {
	cents: 123,
	currency: "USD",
	day: "2026-12-24",
	opened: 4,
	payer: "Example network",
	place: "web",
	requests: 600,
	shown: 500,
	source: "slot",
};
const accepts = (patch: Partial<AdFigureInput>) =>
	adFigureInputSchema.safeParse({ ...figure, ...patch }).success;

describe("a figure staff type in", () => {
	test("needs a real day", () => {
		expect(isAdDay("2026-12-24")).toBe(true);
		expect(isAdDay("2026-02-31")).toBe(false);
		expect(isAdDay("2026-13-01")).toBe(false);
		expect(isAdDay("24-12-2026")).toBe(false);
		expect(accepts({ day: "2026-02-31" })).toBe(false);
	});

	test("may leave a number unknown, but not all of them", () => {
		expect(accepts({})).toBe(true);
		expect(accepts({ cents: null })).toBe(true);
		const none = { cents: null, opened: null, requests: null, shown: null };
		expect(accepts({ ...none, cents: 0 })).toBe(true);
		expect(accepts({ ...none, requests: 0 })).toBe(true);
		expect(accepts(none)).toBe(false);
		expect(accepts({ cents: 1.5 })).toBe(false);
		expect(accepts({ payer: " " })).toBe(false);
	});

	test("holds only the money of a line we count ourselves", () => {
		const line = {
			opened: null,
			place: SERVER,
			requests: null,
			shown: null,
			source: "line",
		} as const;
		expect(accepts(line)).toBe(true);
		expect(accepts({ ...line, shown: 500 })).toBe(false);
		expect(accepts({ ...line, requests: 600 })).toBe(false);
		expect(accepts({ ...line, cents: null })).toBe(false);
	});

	test("names a place where the source runs", () => {
		expect(adPlaceFits("slot", SERVER)).toBe(true);
		expect(adPlaceFits("slot", "launcher")).toBe(true);
		expect(adPlaceFits("slot", "elsewhere")).toBe(false);
		expect(adPlaceFits("line", "game")).toBe(true);
		expect(adPlaceFits("line", "web")).toBe(false);
		for (const page of ["message", "home", "play", "sidebar"] as const) {
			expect(adPlaceFits(page, "web")).toBe(true);
			expect(adPlaceFits(page, "launcher")).toBe(true);
			expect(adPlaceFits(page, "game")).toBe(false);
			expect(adPlaceFits(page, SERVER)).toBe(false);
		}
	});
});
