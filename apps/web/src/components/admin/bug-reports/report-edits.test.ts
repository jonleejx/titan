/// <reference types="bun" />

import { describe, expect, test } from "bun:test";

import { withPageState } from "./report-edits";

// As a plain object: the return type leaves out what the page state adds.
const sent = (...args: Parameters<typeof withPageState>): object =>
	withPageState(...args);

describe("withPageState", () => {
	test("a new status on an open report sends the answers and that it was open", () => {
		expect(sent({ status: "waiting" }, "open", 2)).toEqual({
			seen: 2,
			status: "waiting",
			wasOpen: true,
		});
	});

	test("reopening a report the page showed closed stays possible", () => {
		expect(sent({ status: "open" }, "closed", 2)).toEqual({
			seen: 2,
			status: "open",
		});
	});

	test("closing sends the answers on the page; other edits send nothing more", () => {
		expect(sent({ status: "closed" }, "open", 2)).toEqual({
			seen: 2,
			status: "closed",
		});
		const text: { status?: "open"; subject: string } = { subject: "Door" };
		expect(sent(text, "open", 2)).toEqual({ subject: "Door" });
	});
});
