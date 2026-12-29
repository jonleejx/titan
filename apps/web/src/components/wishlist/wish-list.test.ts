import { describe, expect, test } from "bun:test";

import {
	filterCounts,
	giveLine,
	inOrder,
	type PlayerWish,
	saleLabel,
	underFilter,
} from "./wish-list";

const SHOP = {
	currency: "gems",
	price: 1200,
	sale: 0,
	salePrice: 1200,
} as const;
const MINE = { canGive: true, canTrade: true, copyId: "c", spare: 2 };

const wish = (id: string, fields: Partial<PlayerWish> = {}): PlayerWish => ({
	addedAt: "2026-12-29T00:00:00.000Z",
	fillsBook: false,
	howToGet: null,
	item: {
		effect: null,
		id,
		image: "",
		name: id,
		quality: "Epic",
		slug: id,
		type: "Trail",
	},
	mine: null,
	note: "",
	shop: null,
	...fields,
});

describe("the filters of a friend's wishlist", () => {
	const items = [
		wish("sword", { shop: SHOP }),
		wish("gargoyle", { mine: MINE, shop: SHOP }),
		wish("trail"),
	];

	test("a filter that would show nothing is left out", () => {
		expect(filterCounts(items)).toEqual([
			{ count: 3, filter: "all" },
			{ count: 1, filter: "spare" },
			{ count: 2, filter: "shop" },
		]);
	});

	test("an empty list still has All", () => {
		expect(filterCounts([])).toEqual([{ count: 0, filter: "all" }]);
	});

	test("the book filter shows what fills an empty place", () => {
		expect(underFilter(wish("hat", { fillsBook: true }), "book")).toBe(true);
		expect(underFilter(wish("hat"), "book")).toBe(false);
	});
});

describe("the line under a friend's name", () => {
	test("spare copies first, then what the shop sells besides", () => {
		expect(
			giveLine([
				wish("a", { mine: MINE, shop: SHOP }),
				wish("b", { shop: SHOP }),
				wish("c"),
			])
		).toEqual({
			rest: "and can gift 1 more",
			strong: "You have spares of 1 of these",
		});
	});

	test("without a spare copy it counts the list", () => {
		expect(giveLine([wish("a", { shop: SHOP }), wish("b")])).toEqual({
			rest: "2 items. You can gift 1 of these.",
			strong: "",
		});
		expect(giveLine([wish("a")])).toEqual({ rest: "1 item", strong: "" });
	});
});

test("a new order keeps a row that came in meanwhile, at the end", () => {
	const rows = [wish("a"), wish("new"), wish("b")];
	expect(inOrder(rows, ["b", "a"]).map(({ item }) => item.id)).toEqual([
		"b",
		"a",
		"new",
	]);
});

test("the sale is a part of the price", () => {
	expect(saleLabel({ sale: 0.2 })).toBe("-20%");
	expect(saleLabel({ sale: 0 })).toBeNull();
	expect(saleLabel(null)).toBeNull();
});
