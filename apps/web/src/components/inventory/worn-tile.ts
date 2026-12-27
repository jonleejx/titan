// Which tile of the loadout picker is in the slot already (#3235). Pure.
import { tileKey } from "@hype/contracts/copy-key";

import type { InventoryRow, ItemCopyDef } from "./types";

/**
 * The id of the tile that `worn` is one copy of, for the picker's check mark.
 * None when two tiles fit: mini hats that are alike are a tile each, and the
 * slot does not say which of them it holds.
 */
export function wornTiles(
	rows: readonly InventoryRow[] | undefined,
	worn: ItemCopyDef | null | undefined
): string[] {
	if (!(rows && worn)) {
		return [];
	}
	const key = tileKey(worn);
	const fits = rows.filter(
		(row) => row.itemId === worn.itemId && tileKey(row) === key
	);
	return fits.length === 1 ? fits.map(({ id }) => id) : [];
}
