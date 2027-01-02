import type { BalanceListId } from "@hype/contracts/balance/lists";
import type { Route } from "next";

import type { SuggestionQuery } from "@/components/balance/suggestions/suggestion-list";

/** Opens the list whose votes wait for staff. */
export const WAITING_VOTES_HREF = "/admin/servers/balance/suggestions" as Route;

export const balanceHref = (list: BalanceListId) =>
	`/admin/servers/balance/${list}` as Route;
export const balanceHistoryHref = (list: BalanceListId) =>
	`/admin/servers/balance/${list}/history` as Route;
/** How MvM runs went on each version. */
export const balanceRunsHref = (list: BalanceListId) =>
	`/admin/servers/balance/${list}/runs` as Route;
export const balanceSuggestionsHref = (list: BalanceListId) =>
	`/admin/servers/balance/${list}/suggestions` as Route;

/**
 * The last page that has votes, for a page past it: staff decided the rest of
 * that page, and the votes before it still wait. Null when the page is there.
 */
export function lastSuggestionsHref(
	list: BalanceListId,
	{ page, sort, view, weapon }: SuggestionQuery,
	pages: number
): Route | null {
	if (page <= pages) {
		return null;
	}
	const query = new URLSearchParams({
		page: String(pages),
		sort,
		view,
		...(weapon ? { weapon } : {}),
	});
	return `${balanceSuggestionsHref(list)}?${query}` as Route;
}
