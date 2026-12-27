/// <reference types="bun" />
// On a tablet a row ran over the whole screen: the name at one edge, its
// price or button at the other.
import { describe, expect, test } from "bun:test";

import { PAGE_WIDTH, sideSpace } from "./page-width";

describe("the width of a page", () => {
	test("a phone uses its whole width", () => {
		for (const width of [320, 360, 390, 430]) {
			expect(sideSpace(width)).toBe(0);
		}
	});

	test("a tablet shows the page in the middle, at a readable width", () => {
		for (const width of [744, 820, 1024, 1366]) {
			const page = width - 2 * sideSpace(width);
			expect(page).toBeGreaterThanOrEqual(PAGE_WIDTH);
			expect(page).toBeLessThanOrEqual(PAGE_WIDTH + 1);
		}
	});
});
