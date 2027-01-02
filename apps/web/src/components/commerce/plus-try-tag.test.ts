/// <reference types="bun" />

// The custom tag of a Titan+ member on /plus: when the saved tag may replace
// what the boxes hold (#6867).
import { describe, expect, test } from "bun:test";

import { loadsSaved, tagKey } from "./plus-try-tag";

const key = (tag: string) => tagKey({ tag, tagColor: "E7B53B" });

describe("the saved tag on the stage", () => {
	test("loads first over the example, and again after a change elsewhere", () => {
		expect(loadsSaved(key("Boss"), null, key("Supporter"))).toBe(true);
		expect(loadsSaved(key("Boss"), key("Boss"), key("Boss"))).toBe(false);
		expect(loadsSaved(key("In game"), key("Boss"), key("Boss"))).toBe(true);
	});

	test("a save that fails leaves the typed text", () => {
		// While it runs the new tag shows as saved, then the old one is back.
		expect(loadsSaved(key("New"), key("Boss"), key("New"))).toBe(false);
		expect(loadsSaved(key("Boss"), key("Boss"), key("New"))).toBe(false);
	});

	test("spaces around the typed tag are not sent, so they do not count", () => {
		expect(loadsSaved(key("New"), key("Boss"), key(" New "))).toBe(false);
	});
});
