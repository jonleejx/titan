// Which offer on Steam belongs to which withdrawal: told by its text, its
// player and its items.
import type { LeftoverOffer, OpenPayout, PayoutOrder } from "./payout-backend";
import type { PayoutSteam, SentOffer } from "./steam-payouts";
import {
	isRefinedItem,
	KEY_APPID,
	KEY_CONTEXTID,
	type OfferItem,
} from "./validator";

/** What an offer has to hold to be one of this withdrawal. */
export type OfferedOrder = Omit<LeftoverOffer, "tradeOfferId">;

/** Steam's clock and ours may differ by this much when looking for an offer. */
const CLOCK_SLACK_MS = 10 * 60_000;

/** These very assets and no other; Steam may list them in another order. */
function areItemsOf(
	given: OfferItem[],
	items: NonNullable<OfferedOrder["items"]>
): boolean {
	const ids = new Set(
		given
			.filter((i) => i.appid === KEY_APPID && i.contextid === KEY_CONTEXTID)
			.map((i) => i.assetid)
	);
	return (
		given.length === items.length &&
		ids.size === items.length &&
		items.every((i) => ids.has(i.assetId))
	);
}

/** Exactly what this withdrawal gives, for its player, for nothing in return. */
export const isOfferOf = (offer: SentOffer, order: OfferedOrder): boolean =>
	offer.message === order.message &&
	offer.partner === order.steamId &&
	offer.itemsToReceive === 0 &&
	(order.items?.length
		? order.refined === 0 && areItemsOf(offer.itemsToGive, order.items)
		: offer.itemsToGive.length === order.refined &&
			offer.itemsToGive.every(isRefinedItem));

/** Offers with the text of a withdrawal, from the day it was ordered. */
export function findOffers(
	steam: Pick<PayoutSteam, "findSent">,
	payout: PayoutOrder
): Promise<SentOffer[]> {
	const since = Date.parse(payout.since) || CLOCK_SLACK_MS;
	return steam.findSent(payout.message, since - CLOCK_SLACK_MS);
}

/** A withdrawal just claimed, as the backend lists it from now on. */
export const asSending = (payout: PayoutOrder): OpenPayout => ({
	...payout,
	active: false,
	claimedAt: null,
	state: "sending",
	tradeOfferId: null,
});
