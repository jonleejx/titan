/// <reference types="bun" />
// "Other copies" on a copy's page: a list that is there outlives a refresh
// that fails.
import { expect, test } from "bun:test";
import type { RecentHistory } from "@hype/contracts/item-history";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
	AppRouterContext,
	type AppRouterInstance,
} from "next/dist/shared/lib/app-router-context.shared-runtime";
import { renderToStaticMarkup } from "react-dom/server";

import { ITEMS_KEY } from "../query-keys";
import { SAMPLE_HISTORY_ITEMS, sampleOf } from "./history-sample";
import { RecentMoves } from "./recent-moves";

const ITEM = sampleOf(SAMPLE_HISTORY_ITEMS, 0);
const RECENT: RecentHistory = {
	droppedThisWeek: 3,
	item: ITEM,
	items: [
		{
			at: "2026-12-01T12:00:00.000Z",
			event: "sold",
			from: null,
			id: "move",
			price: null,
			serial: 1000,
			to: null,
			via: null,
		},
	],
	movedThisWeek: 7,
};

/** The section after its last read failed, with what an earlier one gave. */
const draw = (data?: RecentHistory) => {
	const client = new QueryClient({
		// The failed load is shown as it is, not started again.
		defaultOptions: { queries: { retryOnMount: false } },
	});
	client
		.getQueryCache()
		.build(client, { queryKey: [...ITEMS_KEY, "recent", ITEM.id] })
		.setState({ data, error: new Error("busy"), status: "error" });
	return renderToStaticMarkup(
		<AppRouterContext.Provider value={{} as AppRouterInstance}>
			<QueryClientProvider client={client}>
				<RecentMoves item={ITEM} serial={1000} />
			</QueryClientProvider>
		</AppRouterContext.Provider>
	);
};

test("a first load that fails offers Retry", () => {
	expect(draw()).toContain("Retry");
});

test("a failed refresh keeps the list", () => {
	const html = draw(RECENT);
	expect(html).toContain("7 copies");
	expect(html).toContain("This copy");
	expect(html).not.toContain("Retry");
});
