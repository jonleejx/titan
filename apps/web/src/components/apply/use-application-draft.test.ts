/// <reference types="bun" />

// A refresh, Back or linking Discord emptied the whole application: a draft
// gives back only what the form started with, and it started with no answers.
import { describe, expect, test } from "bun:test";

import { readDraft } from "@/lib/form-draft";

import { answersOf, NOTHING_TYPED } from "./use-application-draft";

const TYPED = {
	english: "80",
	listed: "no",
	pitch: "I play every evening.",
	"req:joined": "yes",
	why: "I like to help new players.",
};

describe("the kept answers of a staff application", () => {
	test("every answer and every tick comes back", () => {
		const saved = JSON.stringify({ typed: TYPED });
		expect(readDraft(saved, NOTHING_TYPED)).toEqual({ typed: TYPED });
	});

	test("what the server knows fills what was not typed", () => {
		expect(answersOf({ email: "scout@example.com" }, TYPED)).toEqual({
			...TYPED,
			email: "scout@example.com",
		});
	});

	test("what was typed wins, also an emptied field", () => {
		const known = { email: "scout@example.com", nickname: "Scout" };
		expect(answersOf(known, { email: "", nickname: "Heavy" })).toEqual({
			email: "",
			nickname: "Heavy",
		});
	});
});
