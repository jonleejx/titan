/// <reference types="bun" />
import { expect, test } from "bun:test";

import { blockHeight, cutTiles, isLongGrid } from "./tile-blocks";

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
