// Pets that are out on an expedition (#3612) wait in the bank, held by their
// trip: nobody can wear, trade, sell, breed or release them, and they come home
// as the same copies.
import {
	BANK_COPY_FIELDS,
	BankItemModel,
	InventoryItemModel,
	type mongoose,
} from "@hype/db";

import { isBroken, NOT_BROKEN } from "./broken";
import { type InventoryRowLean, pickCopyData } from "./item-gateway";
import {
	type HoldRef,
	holdFilter,
	leaveHold,
	type ReleasedCopy,
} from "./item-gateway-hold";
import { recordItemEvents } from "./item-history";
import { isWrapped, NOT_WRAPPED } from "./wrapped";

type Id = mongoose.Types.ObjectId;

export const TRIP_VIA = "expedition";
export const TRIP_REF = "PetExpedition";

const holdOf = (tripId: Id): HoldRef => ({ refId: tripId, refType: TRIP_REF });

/** Move one copy out of the bag onto its trip; false when it cannot go. */
export async function holdForTrip(
	userId: Id,
	inventoryId: Id,
	tripId: Id,
	session: mongoose.ClientSession
): Promise<boolean> {
	const row = await InventoryItemModel.findOne(
		{ _id: inventoryId, userId },
		null,
		{ session }
	).lean<InventoryRowLean & { wrap?: unknown }>();
	if (!row || (row.quantity ?? 1) !== 1 || isBroken(row) || isWrapped(row)) {
		return false;
	}
	const { deletedCount } = await InventoryItemModel.deleteOne(
		{
			_id: row._id,
			userId: row.userId,
			...NOT_BROKEN,
			...NOT_WRAPPED,
			quantity: { $not: { $gte: 2 } },
		},
		{ session }
	);
	if (deletedCount !== 1) {
		return false;
	}
	const [serial] = await recordItemEvents(
		[
			{
				event: "banked",
				holderId: row.userId,
				location: "bank",
				ref: { id: tripId, type: TRIP_REF },
				row,
				rowLocation: "inventory",
				via: TRIP_VIA,
			},
		],
		session
	);
	if (serial === undefined) {
		throw new Error("A pet on a trip has no history");
	}
	await BankItemModel.insertMany(
		[
			{
				depositedAt: new Date(),
				itemId: row.itemId,
				...pickCopyData(row, BANK_COPY_FIELDS),
				...(row.favourite ? { favourite: true } : {}),
				...(row.heldUntil ? { heldUntil: row.heldUntil } : {}),
				locked: true,
				lockRef: holdOf(tripId),
				serial,
				sourceInventoryItemId: row._id,
				sourceInventoryLegacyId:
					typeof row.legacyId === "number" ? row.legacyId : undefined,
				steamId: row.steamId ?? undefined,
				userId: row.userId,
			},
		],
		{ session }
	);
	return true;
}

/** Bring every copy of a trip home to its owner's bag. */
export async function returnFromTrip(
	tripId: Id,
	session: mongoose.ClientSession
): Promise<ReleasedCopy[]> {
	return await leaveHold(
		holdFilter(holdOf(tripId)),
		null,
		(row) => ({
			event: "unbanked",
			holderId: row.userId,
			ref: { id: tripId, type: TRIP_REF },
			via: TRIP_VIA,
		}),
		session
	);
}
