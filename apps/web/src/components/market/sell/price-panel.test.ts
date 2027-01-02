/// <reference types="bun" />
// The sell window said "None" for a price it could not read, so a seller
// priced an item as if nobody else sold it.
import { describe, expect, test } from "bun:test";
import { createElement } from "react";

import { renderWithSwitches } from "@/lib/testing/render-with-switches";

import type { MarketItem } from "../types";
import { type ItemQuote, SellPricePanel } from "./price-panel";

const NOTHING: ItemQuote = {
	error: null,
	lastSale: null,
	loading: false,
	lowest: null,
	retry: () => undefined,
	sellNow: null,
	topOrder: null,
};

const panel = (quote: Partial<ItemQuote>) =>
	renderWithSwitches(
		createElement(SellPricePanel, {
			feeNote: "No fee",
			item: { id: "hat", name: "Hat", quality: "Unique" } as MarketItem,
			onSellNow: () => undefined,
			pending: false,
			quote: { ...NOTHING, ...quote },
		}),
		null
	);

describe("the market's numbers in the sell window", () => {
	test("say None when nobody sells or buys the item", () => {
		expect(panel({})).toContain("None");
	});

	test("say that they could not be read, with a way to read them again", () => {
		const html = panel({ error: new Error("No connection.") });
		expect(html).not.toContain("None");
		expect(html).toContain("No connection.");
		expect(html).toContain("Retry");
	});
});
