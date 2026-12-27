/// <reference types="bun" />
// The title of a collection page is in the first HTML (#3152): on a slow phone
// it came only after every script and the whole book.
import { describe, expect, test } from "bun:test";
import { QueryClientProvider } from "@tanstack/react-query";
import { SearchParamsContext } from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import { renderToStaticMarkup } from "react-dom/server";

import { createQueryClient } from "@/components/providers";

import { CollectionBook } from "./collection-book";
import { type CollectionTop, collectionTop } from "./collection-top";
import type { CollectionItem, CollectionResponse } from "./types";

/** A button that is off: it keeps the keyboard focus (ui/button.tsx). */
const BUTTON_OFF = /<button[^>]*\saria-disabled="true"/g;

const item = (over: Partial<CollectionItem>): CollectionItem => ({
	available: false,
	image: "/hat.png",
	itemId: "6b17c15cc0fdef37b62cd290",
	name: "Paper Hat",
	owned: false,
	quality: "Rare",
	...over,
});

const BOOK = {
	count: 1,
	owner: {
		isOwner: true,
		name: "Heavy",
		privateInventory: false,
		steamId: "76561198000000001",
	},
	percent: 25,
	sections: [
		{
			count: 1,
			items: [item({ owned: true, slotId: "6b17c15cc0fdef37b62cd291" })],
			key: "hats",
			title: "Hats",
			total: 4,
		},
		{ count: 0, items: [], key: "none", title: "Nothing yet", total: 0 },
	],
	total: 4,
	view: "book",
} as unknown as CollectionResponse;

const markup = (top?: CollectionTop) =>
	renderToStaticMarkup(
		<SearchParamsContext.Provider value={new URLSearchParams()}>
			<QueryClientProvider client={createQueryClient({ me: null })}>
				<CollectionBook top={top} user="me" view="book" />
			</QueryClientProvider>
		</SearchParamsContext.Provider>
	);

describe("collectionTop", () => {
	test("keeps the numbers and leaves the items out", () => {
		const top = collectionTop(BOOK);
		expect(top.sets).toEqual([{ owned: 1, total: 4 }]);
		expect(top.canTakeOut).toBe(true);
		expect(JSON.stringify(top)).not.toContain("Paper Hat");
	});

	test("nothing to take out of a book with no kept copies", () => {
		const sections = BOOK.sections.map((section) => ({
			...section,
			items: section.items.map(({ slotId: _, ...rest }) => rest),
		}));
		expect(collectionTop({ ...BOOK, sections }).canTakeOut).toBe(false);
	});
});

describe("the first HTML of a collection page", () => {
	test("has the title, the percentage and every button", () => {
		const html = markup(collectionTop(BOOK));
		expect(html).toContain("Collection Book");
		expect(html).toContain("25.00%");
		expect(html).toContain("Take out");
		expect(html).toContain("Item collector");
	});

	test("its two item buttons wait for the items", () => {
		const html = markup(collectionTop(BOOK));
		expect(html.match(BUTTON_OFF)).toHaveLength(2);
	});

	test("shows only the grey boxes when the server could not read it", () => {
		expect(markup()).not.toContain("Collection Book");
	});
});
