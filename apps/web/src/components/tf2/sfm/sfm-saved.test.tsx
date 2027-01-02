/// <reference types="bun" />
// The wardrobe's Saved list outlives a further page, or a refresh, that fails.
import { expect, test } from "bun:test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";

import { ME_QUERY_KEY } from "@/lib/live/query-keys";

import { LOADOUTS_KEY } from "../loadouts/loadout-keys";
import type { LoadoutSummary } from "../loadouts/loadout-queries";
import { SfmSaved } from "./sfm-saved";
import { SAMPLE_SAVED } from "./sfm-saved-sample";

const named = (rows: readonly LoadoutSummary[], name: string) => ({
	pageParams: [null],
	pages: [
		{
			items: rows.slice(0, 1).map((row) => ({ ...row, name })),
			nextCursor: null,
		},
	],
});
const MINE = named(SAMPLE_SAVED.mine, "My rocket kit");
const SAVED = named(SAMPLE_SAVED.saved, "Their rocket kit");

/** The list once the last read of the player's own loadouts failed. */
const draw = (mine?: typeof MINE) => {
	const client = new QueryClient({
		// The failed load is shown as it is, not started again.
		defaultOptions: { queries: { retryOnMount: false } },
	});
	client.setQueryData(ME_QUERY_KEY, { user: { id: "me" } });
	client.setQueryData([...LOADOUTS_KEY, "saved", null], SAVED);
	client
		.getQueryCache()
		.build(client, { queryKey: [...LOADOUTS_KEY, "mine", null] })
		.setState({ data: mine, error: new Error("busy"), status: "error" });
	return renderToStaticMarkup(
		<QueryClientProvider client={client}>
			<SfmSaved onWear={() => undefined} worn={null} />
		</QueryClientProvider>
	);
};

test("a first load that fails offers Retry", () => {
	expect(draw()).toContain("load your loadouts");
});

test("both lists stay when a further page does not load", () => {
	const html = draw(MINE);
	expect(html).toContain("My rocket kit");
	expect(html).toContain("Their rocket kit");
	expect(html).not.toContain("load your loadouts");
});
