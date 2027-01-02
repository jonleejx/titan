/// <reference types="bun" />
// The preview of a paint (#1357) shows a name tag and a title where the game
// does (#6958): a tag on its side of the name in chat, a title over the head.
import { describe, expect, test } from "bun:test";
import type { InventoryRow } from "@hype/contracts/inventory";
import { NAME_TAG_SLOT } from "@hype/contracts/name-tags";

import {
	allSwitches,
	renderWithSwitches,
} from "@/lib/testing/render-with-switches";

import { PaintPreview } from "./paint-preview";
import { tagSideOf } from "./tag-side";

const TAG: InventoryRow = {
	count: 1,
	description: "",
	favourite: false,
	function: "7CF2B0",
	id: "6b17c15cc0fdef37b62cd289",
	image: "",
	itemId: "6b17c15cc0fdef37b62cd290",
	legacyId: 7,
	limited: false,
	name: "Name Tag: Esquire",
	price: 0,
	quality: "Rare",
	sale: 0,
	type: "Name Tag",
};
const TITLE: InventoryRow = {
	...TAG,
	name: "Title: Architect",
	type: "Player Title",
};
const TAGS = /<[^>]*>/g;

/** What the preview reads, from left to right. */
const read = (row: InventoryRow): string =>
	renderWithSwitches(
		<PaintPreview row={row} spec="FF69B4" />,
		allSwitches(true)
	).replace(TAGS, "");

describe("PaintPreview", () => {
	test("a name tag stands before the name in chat", () => {
		expect(read(TAG)).toBe("NowEsquire You : ggPaintedEsquire You : gg");
	});

	test("a tag made for after the name stands there", () => {
		expect(read({ ...TAG, name: "Name Tag: *Esquire" })).toBe(
			"NowYou Esquire : ggPaintedYou Esquire : gg"
		);
	});

	test("a title is over the head, now and painted, and never in chat", () => {
		const text = read(TITLE);
		expect(text).not.toContain(" : gg");
		expect(text.split("Architect")).toHaveLength(3);
		expect(text).toContain("Above your head");
	});
});

describe("tagSideOf", () => {
	const { back, front } = NAME_TAG_SLOT;

	test("the slot it is worn in goes before what it was made for", () => {
		expect(tagSideOf("Name Tag: Esquire", [back])).toBe("back");
		expect(tagSideOf("Name Tag: *Esquire", [front])).toBe("front");
	});

	test("not worn, or worn on both sides, it is the side it was made for", () => {
		expect(tagSideOf("Name Tag: Esquire", [])).toBe("front");
		expect(tagSideOf("Name Tag: *Esquire", [])).toBe("back");
		expect(tagSideOf("Name Tag: Esquire", [back, front])).toBe("front");
		expect(tagSideOf("Name Tag: *Esquire", [back, front])).toBe("back");
	});
});
