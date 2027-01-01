import {
	hashKey,
	type InfiniteData,
	type QueryKey,
	type UseInfiniteQueryResult,
	useInfiniteQuery,
	useQueryClient,
} from "@tanstack/react-query";
import { useEffect, useRef } from "react";

import { uniqueItems } from "@/components/site/infinite-list";
import { api } from "@/lib/api-client";
import {
	type GridView,
	isFirstView,
	nextPageOf,
	pageParams,
} from "./grid-view";
import { INVENTORY_KEY } from "./hooks";
import type { InventoryMode, InventoryPage, InventoryRow } from "./types";

/**
 * The rows of the pages read so far, each once: an item that came in while the
 * player scrolled moves the last row of a page onto the next one.
 */
export const rowsOf = (
	pages: readonly { items: readonly InventoryRow[] }[] | undefined
): InventoryRow[] => uniqueItems(pages, (row) => row.id);

/** Of the pages read so far only the first; the same data when it has no more. */
export const firstPageOnly = <Page>(
	data: InfiniteData<Page>
): InfiniteData<Page> =>
	data.pages.length > 1
		? {
				pageParams: data.pageParams.slice(0, 1),
				pages: data.pages.slice(0, 1),
			}
		: data;

/**
 * A view that was left for another search or filter keeps its first page only.
 * You are at the top when you come back to it, and thousands of tiles from the
 * last time took up to ten seconds to draw there (#1459). Back from another
 * page still finds all of them: nothing was chosen in between.
 */
function useFirstPageAgain(queryKey: QueryKey) {
	const client = useQueryClient();
	const shown = useRef(queryKey);
	useEffect(() => {
		const left = shown.current;
		shown.current = queryKey;
		if (hashKey(left) === hashKey(queryKey)) {
			return;
		}
		const view = client
			.getQueryCache()
			.find<InfiniteData<InventoryPage>>({ exact: true, queryKey: left });
		if (
			!view?.state.data ||
			firstPageOnly(view.state.data) === view.state.data
		) {
			return;
		}
		// A page still on its way would bring the others back with it.
		view.cancel({ revert: true }).then(() => {
			if (view.state.data && view.getObserversCount() === 0) {
				view.setState({ data: firstPageOnly(view.state.data) });
			}
		});
	}, [client, queryKey]);
}

/**
 * A view of a player's items, page by page. `first` is the page the server
 * already fetched, and the mode it is in, to start with.
 */
export const useItemPages = (
	user: string,
	view: GridView,
	enabled: boolean,
	first?: { mode: InventoryMode; page: InventoryPage | undefined }
) => {
	const queryKey = [...INVENTORY_KEY, "items", user, view];
	const query = useInfiniteQuery({
		enabled,
		getNextPageParam: nextPageOf,
		initialData:
			first?.page && isFirstView(view, first.mode)
				? { pageParams: [1], pages: [first.page] }
				: undefined,
		initialPageParam: 1,
		queryFn: ({ pageParam }) =>
			api.get<InventoryPage>(
				`/api/inventory/users/${encodeURIComponent(user)}/items`,
				pageParams(view, pageParam)
			),
		queryKey,
		// `initialData` is optional: the result can still be pending.
	}) as UseInfiniteQueryResult<InfiniteData<InventoryPage>>;
	// After the query: that one has moved on to the new view by then.
	useFirstPageAgain(queryKey);
	return query;
};
