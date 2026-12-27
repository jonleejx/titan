/// <reference types="bun" />
// The check mark of the loadout picker (#3235).
import { describe, expect, test } from "bun:test";

import type { InventoryRow, ItemCopyDef } from "./types";
import { wornTiles } from "./worn-tile";

const row = (id: string, fields: Partial<InventoryRow> = {}) =>
	({
		count: 1,
		id,
		itemId: "ticket",
		level: null,
		type: "Consumable",
		...fields,
	}) as InventoryRow;
const worn = (fields: Partial<ItemCopyDef> = {}) =>
	({ itemId: "ticket", type: "Consumable", ...fields }) as ItemCopyDef;

describe("the tile that is in the slot", () => {
	const TICKETS = [
		row("stack", { count: 456 }),
		row("shiny", { level: 7, shiny: true }),
		row("named", { customName: "Lucky", level: 7 }),
		row("other", { itemId: "balloon" }),
	];

	test("a consumable of any level is its stack", () => {
		expect(wornTiles(TICKETS, worn({ level: 3 }))).toEqual(["stack"]);
		expect(wornTiles(TICKETS, worn({ level: 99 }))).toEqual(["stack"]);
	});

	test("a special copy is its own tile", () => {
		expect(wornTiles(TICKETS, worn({ level: 7, shiny: true }))).toEqual([
			"shiny",
		]);
		expect(wornTiles(TICKETS, worn({ customName: "Lucky" }))).toEqual([
			"named",
		]);
	});

	test("what is worn on the body goes by its level", () => {
		const type = "Name Tag";
		const tags = [
			row("high", { level: 42, type }),
			row("low", { level: 3, type }),
		];
		expect(wornTiles(tags, worn({ level: 3, type }))).toEqual(["low"]);
		expect(wornTiles(tags, worn({ level: 5, type }))).toEqual([]);
	});

	test("no mark for an empty slot, or when two tiles fit", () => {
		expect(wornTiles(TICKETS, null)).toEqual([]);
		expect(wornTiles(undefined, worn())).toEqual([]);
		const type = "Mini Hat";
		const hats = [row("one", { type }), row("two", { type })];
		expect(wornTiles(hats, worn({ type }))).toEqual([]);
	});
});
