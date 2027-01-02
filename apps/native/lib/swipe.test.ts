/// <reference types="bun" />
import { describe, expect, test } from "bun:test";

import { swipedTo } from "./swipe";

const TABS = ["received", "sent", "history"] as const;

describe("a swipe between tabs", () => {
	test("to the left goes on, to the right goes back", () => {
		expect(swipedTo(TABS, "sent", -90)).toBe("history");
		expect(swipedTo(TABS, "sent", 90)).toBe("received");
	});

	test("stops at the first and the last", () => {
		expect(swipedTo(TABS, "received", 90)).toBeUndefined();
		expect(swipedTo(TABS, "history", -90)).toBeUndefined();
	});

	test("a short one does nothing", () => {
		expect(swipedTo(TABS, "sent", -30)).toBeUndefined();
	});
});
