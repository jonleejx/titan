import { describe, expect, test } from "bun:test";

import {
	placeSheet,
	settleSheet,
	sheetHeights,
	sheetTypingHeight,
} from "./sheet-snap";

/** Two different stops, to test the settle and drag rules on their own. */
const stops = { full: 760, half: 480 };

describe("sheetHeights", () => {
	test("a drawer opens at half the screen and grows to nearly all of it", () => {
		expect(sheetHeights(800)).toEqual({ full: 760, half: 400 });
		// A phone with a home indicator: the drawer floats 42px above the edge.
		expect(sheetHeights(844, 42)).toEqual({ full: 762, half: 422 });
	});

	test("one that fits only gives a little to a pull up and stays at half", () => {
		const fits = { full: 400, half: 400 };
		expect(placeSheet(600, fits)).toEqual({ height: 440, shift: 0 });
		expect(settleSheet(600, -1, fits)).toBe("half");
		expect(placeSheet(400, fits)).toEqual({ height: 400, shift: 0 });
	});

	test("a short screen never puts half above the typing height", () => {
		expect(sheetHeights(60).half).toBeLessThanOrEqual(sheetTypingHeight(60));
	});

	test("with the keyboard up it takes the room above it, less the gap", () => {
		expect(sheetTypingHeight(420)).toBe(380);
		expect(sheetTypingHeight(20)).toBe(0);
	});
});

describe("settleSheet", () => {
	test("a slow release goes to the nearer stop", () => {
		expect(settleSheet(560, 0, stops)).toBe("half");
		expect(settleSheet(700, 0, stops)).toBe("full");
	});

	test("a flick down from full stops at half, not closed", () => {
		expect(settleSheet(740, 1.2, stops)).toBe("half");
	});

	test("a flick down at half closes it", () => {
		expect(settleSheet(480, 0.8, stops)).toBe("closed");
	});

	test("a flick up at half opens it to full", () => {
		expect(settleSheet(520, -1, stops)).toBe("full");
	});

	test("let go well below half, it closes", () => {
		expect(settleSheet(250, 0, stops)).toBe("closed");
		expect(settleSheet(350, 0, stops)).toBe("half");
	});
});

describe("placeSheet", () => {
	test("grows between the stops", () => {
		expect(placeSheet(600, stops)).toEqual({ height: 600, shift: 0 });
	});

	test("slides down below half", () => {
		expect(placeSheet(400, stops)).toEqual({ height: 480, shift: 80 });
	});

	test("gives only a fifth past full", () => {
		expect(placeSheet(860, stops)).toEqual({ height: 780, shift: 0 });
	});
});
