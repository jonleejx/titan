/// <reference types="bun" />
import { expect, test } from "bun:test";

import type { InventoryRow } from "./types";
import { firstPageOnly, rowsOf } from "./use-item-pages";

const page = (...ids: string[]) => ({
	items: ids.map((id) => ({ id }) as InventoryRow),
});

test("an item that came in while the player scrolled shows no row twice", () => {
	expect(rowsOf(undefined)).toEqual([]);
	// "b" moved from the end of page 1 to the start of page 2.
	const rows = rowsOf([page("a", "b"), page("b", "c")]);
	expect(rows.map((row) => row.id)).toEqual(["a", "b", "c"]);
});

test("a view that was left keeps its first page", () => {
	const one = { pageParams: [1], pages: [page("a")] };
	expect(firstPageOnly(one)).toBe(one);
	expect(
		firstPageOnly({ pageParams: [1, 2], pages: [page("a"), page("b")] })
	).toEqual(one);
});
