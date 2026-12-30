/// <reference types="bun" />

import { describe, expect, test } from "bun:test";

import { plainEnglish } from "@/i18n/translate";

import type { InventoryEntry } from "../types";
import { priceError, priceLimit } from "./price-field";

const hat = {
	inventoryItemId: "a",
	item: { id: "hat", name: "Hat", price: 500, quality: "Unique" },
} as InventoryEntry;

const errorOf = (price: string, forItems: boolean) =>
	priceError(
		price,
		forItems,
		priceLimit(hat, price, plainEnglish),
		plainEnglish
	);

describe("priceError", () => {
	test("the credits on top of wanted items have the same limit as a price", () => {
		expect(errorOf("10", true)).toBeNull();
		expect(errorOf("10.01", true)).toContain("The most you can ask is");
		expect(errorOf("10.01", true)).toBe(errorOf("10.01", false));
	});

	test("the credits on top are optional: none, or 0", () => {
		expect(errorOf("", true)).toBeNull();
		expect(errorOf("0", true)).toBeNull();
		expect(errorOf("", false)).toBe("Enter a price above $0.");
		expect(errorOf("0", false)).toBe("Enter a price above $0.");
	});

	test("a third decimal is refused at the field in both ways of selling", () => {
		const words = "Use at most two decimals, like 4.25.";
		expect(errorOf("9.999", false)).toBe(words);
		expect(errorOf("9.999", true)).toBe(words);
	});
});
