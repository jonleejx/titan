/// <reference types="bun" />
import { describe, expect, test } from "bun:test";

import {
	christmasAt,
	christmasSeason,
	latestChristmas,
} from "./christmas-season";
import { CHRISTMAS_2026 } from "./flair-item";
import { defaultSantaSchedule } from "./secret-santa-schedule";

const at = (iso: string) => Date.parse(iso);
const HOUR = 3_600_000;

describe("Christmas (#6997)", () => {
	// Two years in a row: nobody has to do anything for the second one.
	for (const year of [2026, 2027]) {
		test(`${year}: the clock over 30 November and over 2 January`, () => {
			expect(christmasAt(at(`${year}-11-30T23:59:59.999Z`))).toBe(false);
			expect(christmasAt(at(`${year}-12-01T00:00:00.000Z`))).toBe(true);
			expect(christmasAt(at(`${year}-12-31T23:59:59.999Z`))).toBe(true);
			expect(christmasAt(at(`${year + 1}-01-01T00:00:00.000Z`))).toBe(true);
			expect(christmasAt(at(`${year + 1}-01-02T15:59:59.999Z`))).toBe(true);
			expect(christmasAt(at(`${year + 1}-01-02T16:00:00.000Z`))).toBe(false);
		});
	}

	test("hour by hour through two years it turns on twice and off twice", () => {
		const turns: string[] = [];
		const last = at("2028-02-01T00:00:00Z");
		let on = false;
		for (let t = at("2026-02-01T00:00:00Z"); t < last; t += HOUR) {
			if (christmasAt(t) !== on) {
				on = !on;
				turns.push(new Date(t).toISOString().slice(0, 13));
			}
		}
		expect(turns).toEqual([
			"2026-12-01T00",
			"2027-01-02T16",
			"2027-12-01T00",
			"2028-01-02T16",
		]);
	});

	test("between two seasons the last one counts", () => {
		expect(latestChristmas(at("2026-12-25T00:00:00Z")).year).toBe(2026);
		expect(latestChristmas(at("2027-01-01T00:00:00Z")).year).toBe(2026);
		expect(latestChristmas(at("2027-07-01T00:00:00Z")).year).toBe(2026);
		expect(latestChristmas(at("2027-12-01T00:00:00Z")).year).toBe(2027);
	});

	test("an invalid time is not Christmas", () => {
		expect(christmasAt(Number.NaN)).toBe(false);
	});

	test("the flair season and Secret Santa end with it", () => {
		const { from, until } = christmasSeason(2026);
		expect(CHRISTMAS_2026).toMatchObject({ from, until });
		for (const year of [2026, 2027]) {
			expect(at(defaultSantaSchedule(year).deliverAt)).toBe(
				christmasSeason(year).until
			);
		}
	});
});
