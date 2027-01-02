import { describe, expect, test } from "bun:test";

import { neighbour, swipeWay } from "./touch-gestures";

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

describe("the tab beside the open one", () => {
	const tabs = ["all", "open", "closed"];
	const beside = (lit: string, way: "next" | "previous") =>
		neighbour(tabs, (tab) => tab === lit, way);

	test("is the next or the previous", () => {
		expect(beside("open", "next")).toBe("closed");
		expect(beside("open", "previous")).toBe("all");
	});

	test("is none at the ends, or when no tab is open", () => {
		expect(beside("closed", "next")).toBeUndefined();
		expect(beside("all", "previous")).toBeUndefined();
		expect(beside("gone", "next")).toBeUndefined();
	});
});
