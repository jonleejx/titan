/// <reference types="bun" />

// The large deal is the largest picture of the shop. What is behind a
// <Suspense> comes after the rest of a large page (#3100), so it has none.
import { expect, test } from "bun:test";
import {
	DRAWN_THEMES,
	FLAIR,
	themePieceId,
} from "@hype/contracts/flair-catalog";
import { siteFlairImage } from "@hype/contracts/site-items";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToString } from "react-dom/server";

import type { ShopItem } from "../types";
import { HeroPicture } from "./hero-tile";

const BOUNDARY = "<!--$";

const html = (image: string) => {
	const item: ShopItem = {
		description: "",
		featured: false,
		id: "1",
		image,
		legacyId: null,
		name: "The large deal",
		previewable: false,
		price: 100,
		quality: "Unique",
		sale: 0,
		salePrice: 100,
		type: "Cosmetic",
	};
	return renderToString(
		<QueryClientProvider client={new QueryClient()}>
			<HeroPicture item={item} />
		</QueryClientProvider>
	);
};

test("a site look is in the page itself, with its picture asked for", () => {
	const banner = String(themePieceId(DRAWN_THEMES[0]?.id ?? "", "banner"));
	const shown = html(siteFlairImage(banner));
	expect(shown).toContain('aria-label="The large deal"');
	expect(shown).toContain('rel="preload"');
	expect(shown).toContain("flair-banner");
	expect(shown).not.toContain(BOUNDARY);
});

test("no kind of site look brings a boundary of its own", () => {
	const kinds = new Map(FLAIR.map((item) => [item.kind, item.id]));
	expect(kinds.size).toBeGreaterThan(3);
	for (const id of kinds.values()) {
		expect(html(siteFlairImage(id))).not.toContain(BOUNDARY);
	}
});

test("every other item is the ordinary picture", () => {
	expect(html("/assets/items/hat.png")).toContain("<img");
});
