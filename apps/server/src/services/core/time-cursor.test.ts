import { describe, expect, test } from "bun:test";

import { readTimeCursor } from "./time-cursor";

const ID = "6560f0f0f0f0f0f0f0f0f0f0";
const at = new Date("2026-12-20T12:00:00.123Z");

describe("readTimeCursor", () => {
	test("reads the place a list wrote, in both bases", () => {
		for (const base of [10, 36] as const) {
			const read = readTimeCursor(`${at.getTime().toString(base)}_${ID}`, base);
			expect(read?.at).toEqual(at);
			expect(String(read?.id)).toBe(ID);
		}
	});

	test("no cursor is the first page", () => {
		expect(readTimeCursor(undefined, 10)).toBeNull();
		expect(readTimeCursor("", 36)).toBeNull();
	});

	test("anything else is refused, a time outside the calendar too", () => {
		for (const bad of [
			"junk",
			`_${ID}`,
			`12x_${ID}`,
			`${at.getTime()}_`,
			`${at.getTime()}_nope`,
			`99999999999999999_${ID}`,
		]) {
			expect(() => readTimeCursor(bad, 10)).toThrow(
				"Invalid pagination cursor"
			);
		}
		expect(() => readTimeCursor(`zzzzzzzzzzzz_${ID}`, 36)).toThrow(
			"Invalid pagination cursor"
		);
	});
});
