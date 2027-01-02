/// <reference types="bun" />
import { expect, test } from "bun:test";

import {
	blockHeight,
	cutTiles,
	isLongGrid,
	nextLists,
	type ShownLists,
} from "./tile-blocks";

const tiles = (count: number) => Array.from({ length: count }, (_, i) => i);

test("a page of items is no long grid", () => {
	expect(isLongGrid(200)).toBe(false);
	expect(isLongGrid(201)).toBe(true);
});

test("every tile is there once, in its order, in whole rows", () => {
	for (const columns of [1, 4, 7, 13, 30]) {
		const { blocks, first } = cutTiles(tiles(1000), columns);
		expect([...first, ...blocks.flat()]).toEqual(tiles(1000));
		expect(first.length).toBeGreaterThanOrEqual(200);
		expect(first.length % columns).toBe(0);
		for (const block of blocks.slice(0, -1)) {
			expect(block.length % columns).toBe(0);
		}
	}
});

test("a tile keeps its block when more of them come", () => {
	const before = cutTiles(tiles(400), 7);
	const after = cutTiles(tiles(600), 7);
	expect(after.first).toEqual(before.first);
	expect(after.blocks.slice(0, before.blocks.length - 1)).toEqual(
		before.blocks.slice(0, -1)
	);
	expect(after.blocks[before.blocks.length - 1]).toEqual(
		expect.arrayContaining(before.blocks.at(-1) ?? [])
	);
});

test("the height of a block has a gap between its rows only", () => {
	const shape = { columns: 4, gap: 6, side: 80 };
	expect(blockHeight(4, shape)).toBe(80);
	expect(blockHeight(5, shape)).toBe(166);
});

const start = (
	list: string,
	pages: number[] | undefined
): ShownLists<number> => ({
	gone: [],
	shown: { id: 0, list, pages },
});

test("a long list that is searched goes as it is, beside the new one", () => {
	const long = start("all", [1, 2, 3]);
	const searched = nextLists(long, "hat", undefined);
	expect(searched.gone).toEqual([long.shown]);
	expect(searched.shown).toEqual({ id: 1, list: "hat", pages: undefined });
	// Its answer fills the same new grid.
	const answered = nextLists(searched, "hat", [4]);
	expect(answered.gone).toEqual([long.shown]);
	expect(answered.shown).toEqual({ id: 1, list: "hat", pages: [4] });
});

test("more pages, a short list and one without items keep their grid", () => {
	expect(nextLists(start("all", [1]), "all", [1, 2])).toEqual(
		start("all", [1, 2])
	);
	expect(nextLists(start("all", [1, 2]), "all", [1])).toEqual(
		start("all", [1])
	);
	expect(nextLists(start("all", [1]), "hat", undefined)).toEqual(
		start("hat", undefined)
	);
	expect(nextLists(start("hat", undefined), "all", [1, 2])).toEqual(
		start("all", [1, 2])
	);
});

test("each list that is taken apart keeps a grid of its own", () => {
	let lists = start("all", [1, 2]);
	lists = nextLists(lists, "hat", [1, 2, 3]);
	lists = nextLists(lists, "all", [1]);
	expect(lists.shown.id).toBe(2);
	expect(lists.gone.map(({ id, list }) => [id, list])).toEqual([
		[1, "hat"],
		[0, "all"],
	]);
});
