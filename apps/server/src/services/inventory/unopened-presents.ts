// Which copies are presents (#1351) that are still wrapped, from the item
// history: it has every wrapping, wherever the copy is now (an inventory, a
// parcel, a game) and also after it is gone.
import type { ItemCopyView } from "@hype/contracts/item-copy";
import { ItemHistoryModel, type mongoose } from "@hype/db";

interface WrapEntry {
	at: Date;
	event: string;
	holderId?: mongoose.Types.ObjectId | null;
	seq: number;
	serial: number;
}

/**
 * The copies with these serials that are presents now, as the present: all but
 * the ones that `playerId` wrapped (null: all of them). A serial in this map
 * must not stand next to the item inside.
 */
export async function unopenedPresents(
	serials: readonly unknown[],
	playerId: string | null
): Promise<Map<number, ItemCopyView>> {
	const wanted = [...new Set(serials)].filter(
		(one): one is number => typeof one === "number" && one > 0
	);
	if (wanted.length === 0) {
		return new Map();
	}
	const entries = await ItemHistoryModel.find(
		{ event: { $in: ["unwrapped", "wrapped"] }, serial: { $in: wanted } },
		{ _id: 0, at: 1, event: 1, holderId: 1, seq: 1, serial: 1 }
	).lean<WrapEntry[]>();
	const last = new Map<number, WrapEntry>();
	for (const entry of entries) {
		if (entry.seq >= (last.get(entry.serial)?.seq ?? 0)) {
			last.set(entry.serial, entry);
		}
	}
	const presents = [...last.values()].filter(
		({ event, holderId }) =>
			event === "wrapped" && (!playerId || String(holderId) !== playerId)
	);
	return new Map(
		presents.map(({ at, serial }): [number, ItemCopyView] => [
			serial,
			{ wrap: { at: at.toISOString(), by: null, self: false } },
		])
	);
}
