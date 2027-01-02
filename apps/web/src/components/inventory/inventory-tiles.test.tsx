/// <reference types="bun" />
// The inventory grid as the server draws it (#1459). How lists take turns is in
// tile-blocks.test.ts.
import { expect, test } from "bun:test";

import { renderWithSwitches } from "@/lib/testing/render-with-switches";

import { InventoryTiles } from "./inventory-tiles";
import type { InventoryRow } from "./types";

const GRID = 'data-long-list="tiles"';
const MARKED = 'data-selected=""';

const page = (...ids: string[]) => ({
	items: ids.map(
		(id) =>
			({
				count: 1,
				favourite: false,
				id,
				itemId: `item-${id}`,
				name: `Hat ${id}`,
				quality: "Rare",
			}) as unknown as InventoryRow
	),
});

const draw = (pages: ReturnType<typeof page>[] | undefined) =>
	renderWithSwitches(
		<InventoryTiles
			grouped={false}
			leaving={new Set()}
			list="all"
			onPick={() => undefined}
			owner={undefined}
			pages={pages}
			shownId="b"
		/>,
		null
	);

test("the items of all pages are in one grid, the asked one marked", () => {
	const html = draw([page("a", "b"), page("b", "c")]);
	expect(html.split(GRID)).toHaveLength(2);
	expect(html.split(MARKED)).toHaveLength(2);
	expect(html.split("<button")).toHaveLength(4);
});

test("no grid while the list loads or has no items", () => {
	expect(draw(undefined)).toBe("");
	expect(draw([page()])).toBe("");
});
