// The items of a trade offer as the player who accepts saw them. The offer page
// gets how each item looks, the accept sends that back, and the swap
// (./trade-execute.ts) compares it, like the trade tax the player saw
// (./trade-tax.ts). Another look only asks to look again; what ends an offer
// is in ./trade-agreed.ts.
import type { AcceptOfferBody } from "@hype/contracts/trade-tax";
import { InventoryItemModel } from "@hype/db";

import type { ObjectId, Session } from "./common";
import { LOOK_FIELDS, lookOf, remembered } from "./live-trade-looks";

/** By inventory id. */
type SeenLooks = NonNullable<AcceptOfferBody["looks"]>;

interface OfferedItem {
	inventoryItemId: ObjectId;
	ownerId: ObjectId;
}

type LookRow = Record<string, unknown> & {
	userId: ObjectId;
	wrap?: { at: Date } | null;
};

/** A present looks the same whatever is in it: its look must not tell. */
const lookOfRow = (row: LookRow): string =>
	row.wrap ? `present-${row.wrap.at.getTime()}` : lookOf(row);

/** How each of these items looks now; null when its owner has it no more. */
export async function offeredLooks(
	items: readonly OfferedItem[],
	session?: Session
): Promise<(item: OfferedItem) => string | null> {
	const rows =
		items.length === 0
			? []
			: await InventoryItemModel.find(
					{ _id: { $in: items.map((item) => item.inventoryItemId) } },
					{ ...LOOK_FIELDS, userId: 1 },
					{ session }
				).lean<LookRow[]>();
	const byId = new Map(rows.map((row) => [String(row._id), row]));
	return ({ inventoryItemId, ownerId }) => {
		const row = byId.get(String(inventoryItemId));
		return row && String(row.userId) === String(ownerId)
			? lookOfRow(row)
			: null;
	};
}

/**
 * Whether an item the partner gets looks different from what they saw. New
 * kills and a little wear are no change. An accept without `seen` (an older
 * page) is not compared, and an item that is gone is for the item gateway to
 * refuse.
 */
export async function looksDifferent(
	items: readonly OfferedItem[],
	senderId: ObjectId,
	seen: SeenLooks | undefined,
	session: Session
): Promise<boolean> {
	if (!seen) {
		return false;
	}
	const given = items.filter(
		(item) => String(item.ownerId) === String(senderId)
	);
	const lookNow = await offeredLooks(given, session);
	return given.some((item) => {
		const now = lookNow(item);
		return (
			now !== null &&
			remembered(seen[String(item.inventoryItemId)], now) === null
		);
	});
}
