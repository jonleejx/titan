import { describe, expect, test } from "bun:test";

import { swipeWay } from "./touch-gestures";

describe("a swipe", () => {
	test("to the left goes on, to the right goes back", () => {
		expect(swipeWay(-120, 10, 200)).toBe("next");
		expect(swipeWay(120, -10, 200)).toBe("previous");
	});

	test("is long, quick and level", () => {
		expect(swipeWay(-40, 0, 200)).toBeNull();
		expect(swipeWay(-120, 0, 1200)).toBeNull();
		expect(swipeWay(-120, 80, 200)).toBeNull();
	});
});
