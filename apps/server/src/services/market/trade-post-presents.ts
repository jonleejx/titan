// Presents (#1351) on a trade post or in a trade offer whose copy is no longer
// in an inventory. A post keeps the item it named, so without this it would
// tell what was inside as soon as the present left (#6864, #6940).
import type { ItemCopyView } from "@hype/contracts/item-copy";
import { BankItemModel, ItemHistoryModel } from "@hype/db";

import { storeCatalog } from "../inventory/catalog-cache";
import { heldCopies } from "../inventory/item-copies";
import { sortSpec } from "../inventory/sort";
import { type Id, type ObjectId, toObjectId } from "./common";

/** A copy as a post or an offer names it. */
export interface NamedCopy {
	inventoryItemId: ObjectId;
	itemId: ObjectId;
}

interface HistoryEntry {
	at: Date;
	event: string;
	rowId?: ObjectId | null;
	serial: number;
}

/**
 * The items of `copies` in every rarity. Enchanting (#298) makes a copy another
 * rarity of its item, so it can have left as one that the post does not name.
 */
async function everyRarity(copies: readonly NamedCopy[]): Promise<ObjectId[]> {
	const named = new Set(copies.map((copy) => String(copy.itemId)));
	const catalog = await storeCatalog(named);
	const baseOf = (id: string) => String(catalog.get(id)?.parentId ?? id);
	const bases = new Set([...named].map(baseOf));
	const related = [...catalog.keys()].filter((id) => bases.has(baseOf(id)));
	return [...new Set([...named, ...related])].map(toObjectId);
}

/** The presents that a game or a giveaway holds: the held row is still wrapped. */
async function heldPresents(
	copies: readonly NamedCopy[],
	itemIds: readonly ObjectId[],
	viewerId: Id | null
): Promise<Map<string, ItemCopyView>> {
	const rows = await BankItemModel.find(
		{
			deleted: false,
			itemId: { $in: itemIds },
			sourceInventoryItemId: { $in: copies.map((c) => c.inventoryItemId) },
			wrap: { $ne: null },
		},
		{ sourceInventoryItemId: 1 }
	).lean();
	const views = await heldCopies(
		rows.map((row) => row._id),
		viewerId
	);
	return new Map(
		rows.map((row) => [
			String(row.sourceInventoryItemId),
			views.get(String(row._id)) ?? {},
		])
	);
}

/**
 * The copies that were a present when they left the inventory for good: won by
 * somebody else, used or destroyed. Only the item history still knows: it has
 * every wrapping, and each entry names the row that the copy had. Nobody has
 * that row any more, so it is a present for everybody.
 */
async function leftAsPresents(
	copies: readonly NamedCopy[],
	itemIds: readonly ObjectId[]
): Promise<Map<string, ItemCopyView>> {
	const serials = await ItemHistoryModel.distinct("serial", {
		event: "wrapped",
		itemId: { $in: itemIds },
	});
	if (serials.length === 0) {
		return new Map();
	}
	// The index {serial, seq: -1} read backwards: each copy's oldest entry first.
	const entries = await ItemHistoryModel.find(
		{ serial: { $in: serials } },
		{ at: 1, event: 1, rowId: 1, serial: 1 }
	)
		.sort(sortSpec(["serial", -1], ["seq", 1]))
		.lean<HistoryEntry[]>();
	const wrappedAt = new Map<number, Date>();
	// What the last entry of each row leaves: a present, or an open copy.
	const lastOf = new Map<string, Date | undefined>();
	for (const { at, event, rowId, serial } of entries) {
		if (event === "wrapped") {
			wrappedAt.set(serial, at);
		} else if (event === "unwrapped") {
			wrappedAt.delete(serial);
		}
		lastOf.set(String(rowId), wrappedAt.get(serial));
	}
	return new Map(
		copies.flatMap(({ inventoryItemId }): [string, ItemCopyView][] => {
			const id = String(inventoryItemId);
			const at = lastOf.get(id);
			return at
				? [[id, { wrap: { at: at.toISOString(), by: null, self: false } }]]
				: [];
		})
	);
}

/**
 * The presents among `copies`, which are in no inventory any more, by the
 * inventory id they had. One that a game or a giveaway holds is as `viewerId`
 * sees it: whoever wrapped it and still owns it knows what is inside.
 */
export async function awayPresents(
	copies: readonly NamedCopy[],
	viewerId: Id | null
): Promise<Map<string, ItemCopyView>> {
	if (copies.length === 0) {
		return new Map();
	}
	const itemIds = await everyRarity(copies);
	const [held, left] = await Promise.all([
		heldPresents(copies, itemIds, viewerId),
		leftAsPresents(copies, itemIds),
	]);
	return new Map([...left, ...held]);
}
