// The wear of a kept weapon while it is on sale. Its durability can still go
// down on the listing or in the hold (#3130), so a sale compares it with what
// the buyer agreed to, by the rule of a trade offer (./trade-agreed.ts).
import { weaponWear } from "@hype/contracts/weapon-wear";
import { BankItemModel } from "@hype/db";

import type { MarkRead } from "../inventory/copy-marks";
import { MarketError, type ObjectId, type Session } from "./common";
import { farMoreWorn } from "./trade-agreed";

type WeaponCopy = Pick<MarkRead, "weapon">;

/** Percent of its durability a copy has left; null for one that never wears. */
const wearOf = (copy: WeaponCopy | null | undefined): number | null =>
	copy?.weapon ? (weaponWear(copy.weapon)?.percent ?? null) : null;

/**
 * Refuse a listed weapon that is far more worn than the page showed the buyer.
 * `seen` is unset for a copy without wear and for a page that does not send it.
 */
export function assertWearAsSeen(
	listing: { snapshot?: WeaponCopy | null },
	seen: number | undefined
): void {
	if (farMoreWorn(seen, wearOf(listing.snapshot))) {
		throw new MarketError(
			409,
			"LISTING_CHANGED",
			"This weapon is more worn than the page showed. Look at it again first."
		);
	}
}

/** The wear of the item an auction holds, as its leading bid keeps it. */
export async function heldWear(
	heldItemId: ObjectId | null | undefined,
	session: Session
): Promise<number | null> {
	if (!heldItemId) {
		return null;
	}
	const held = await BankItemModel.findById(
		heldItemId,
		{
			"weapon.durability": 1,
			"weapon.maxDurability": 1,
			"weapon.source": 1,
		},
		{ session }
	).lean<WeaponCopy>();
	return wearOf(held);
}
