/// <reference types="bun" />
// A pick the server refused: an item that was sold or traded in another tab
// must not block every next try.
import { expect, test } from "bun:test";
import type { CasinoItem } from "@hype/contracts/casino";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { ApiError } from "@/lib/api-client";

import { STAKE_ITEMS_KEY, usePicksRefused } from "./stake-picker";

const PICKED = [{ id: "i0" }, { id: "i1" }] as CasinoItem[];
const LIST = [...STAKE_ITEMS_KEY, "all", ""];

/** The pick after `error`, and whether the list is read again. */
function refusedWith(error: unknown) {
	const client = new QueryClient();
	client.setQueryData(LIST, { groups: [], total: 0 });
	let picks = PICKED;
	const refused: ((error: unknown) => unknown)[] = [];
	const Page = (): ReactNode => {
		refused.push(
			usePicksRefused((next) => {
				picks = typeof next === "function" ? next(picks) : next;
			})
		);
		return null;
	};
	renderToStaticMarkup(
		<QueryClientProvider client={client}>
			<Page />
		</QueryClientProvider>
	);
	refused[0]?.(error);
	return { picks, readAgain: client.getQueryState(LIST)?.isInvalidated };
}

test("an item that is gone leaves the pick and the list", () => {
	const gone = new ApiError(409, "ITEM_UNAVAILABLE", "No longer available");
	expect(refusedWith(gone)).toEqual({ picks: [], readAgain: true });
});

test("any other error keeps the pick for the next try", () => {
	const { picks } = refusedWith(new TypeError("Failed to fetch"));
	expect(picks).toBe(PICKED);
});
