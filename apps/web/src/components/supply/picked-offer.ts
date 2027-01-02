import type { SupplyOffer } from "@hype/contracts/supply";

import { offerOf } from "@/components/items/share/shared-item";

/**
 * The offer the order window shows: as the server last described it (price,
 * stock, state), or as it was picked once it is off the list. An order that is
 * refused because the offer just sold out or ended reads the list again, and
 * the window must stay to say why, with the chosen friend still in it.
 */
export const pickedOffer = (
	offers: readonly SupplyOffer[] | undefined,
	picked: SupplyOffer | null
): SupplyOffer | null => offers?.find(({ id }) => id === picked?.id) ?? picked;

/**
 * Where "Sign in to order" in that window comes back to: the tab it is on,
 * with the window open again (`?item=`) when the link finds this same offer.
 */
export function orderReturnPath(
	pathname: string,
	offers: readonly SupplyOffer[] | undefined,
	picked: SupplyOffer | null
): string {
	const item = picked?.items[0]?.id;
	return item && offerOf(offers, item)?.id === picked?.id
		? `${pathname}?item=${item}`
		: pathname;
}
