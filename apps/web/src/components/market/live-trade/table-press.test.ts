/// <reference types="bun" />
import { describe, expect, test } from "bun:test";

import { createAttemptKeys } from "@/lib/attempt-keys";

import {
	isStillAsked,
	type Press,
	pressAnswered,
	pressFailed,
	pressKey,
} from "./table-press";

const add: Press = { body: { itemId: "hat", type: "add_item" }, to: "actions" };
const takeOff: Press = {
	body: { itemId: "hat", type: "remove_item" },
	to: "actions",
};
const line: Press = { body: { text: "hi" }, key: "line-1", to: "messages" };
const LOST = new TypeError("Failed to fetch");

describe("a question about the table", () => {
	test("closes once the table changes", () => {
		expect(isStillAsked(null, 4)).toBe(false);
		expect(isStillAsked(4, 4)).toBe(true);
		expect(isStillAsked(4, 5)).toBe(false);
	});
});

describe("a press at the trade table", () => {
	test("goes out with the same key after a lost answer", () => {
		const attempts = createAttemptKeys();
		const first = pressKey(attempts, add);
		pressFailed(attempts, add, LOST);
		expect(pressKey(attempts, add)).toBe(first);
		// A chat line in between changes nothing on the table.
		expect(pressKey(attempts, line)).toBe("line-1");
		pressAnswered(attempts, line);
		expect(pressKey(attempts, add)).toBe(first);
	});

	test("an item added again after it was taken off is a new press", () => {
		const attempts = createAttemptKeys();
		const first = pressKey(attempts, add);
		pressFailed(attempts, add, LOST);
		pressKey(attempts, takeOff);
		pressAnswered(attempts, takeOff);
		expect(pressKey(attempts, add)).not.toBe(first);
	});
});
