// Items that came in with a payment or a gift which is not finished yet: the
// player accepted on Steam, and the backend has not credited the order (or
// written down the donation) so far. They may still go back, so no withdrawal
// uses them and they are no stock. An item gets a new asset id in every trade,
// so the ids come from the exchange and never from the offer. Whatever can't be
// told throws: then nothing is claimed in that look.
import { type Backend, BackendError } from "./backend";
import type { OpenOrderOffer, OrderOfferBackend } from "./order-offer-backend";
import { FAILED_STATES, type SteamPort, tradeStatusName } from "./trade-wait";
import { OfferState, TRADE_ROLLED_BACK, TradeStatus } from "./validator";

/** The backend's list limits: a list this long may have left something out. */
const ORDERS_LIMIT = 100;
const DONATIONS_LIMIT = 100;
const ORDER_OFFERS_LIMIT = 200;

/** Offer states in which the bot has none of the items. */
const NOTHING_CAME = new Set<number>([
	...FAILED_STATES,
	OfferState.Active,
	OfferState.CreatedNeedsConfirmation,
	OfferState.InEscrow,
]);

export interface UncreditedDeps {
	backend: Pick<Backend, "pendingDonations" | "unfulfilled">;
	/** Sent offers that are still out: nothing came in with them. */
	live: ReadonlySet<string>;
	orderOffers: Pick<OrderOfferBackend, "openOrderOffers">;
	steam: Pick<SteamPort, "getExchange" | "getOffer">;
}

/** A complete list, or an error. */
async function listOf<T>(
	name: string,
	limit: number,
	read: () => Promise<T[]>
): Promise<T[]> {
	const list = await read();
	if (list.length >= limit) {
		throw new Error(`too many open ${name} to tell which items are free`);
	}
	return list;
}

/** A server from before the bot's own offers for orders (404) has none of them. */
const askedOffers = (
	orderOffers: UncreditedDeps["orderOffers"]
): Promise<OpenOrderOffer[]> =>
	orderOffers.openOrderOffers().catch((error: unknown) => {
		if (error instanceof BackendError && error.status === 404) {
			return [];
		}
		throw error;
	});

/** Offers that may have brought items nobody was credited for yet. */
async function offersOf(deps: UncreditedDeps): Promise<Set<string>> {
	const { backend, live, orderOffers } = deps;
	const ids = new Set<string>();
	// The bot's own offers first: an accepted one goes from this list to the next.
	const asked = await listOf("order offers", ORDER_OFFERS_LIMIT, () =>
		askedOffers(orderOffers)
	);
	for (const { orderId, tradeOfferId } of asked) {
		if (tradeOfferId === null) {
			throw new Error(`the offer for order ${orderId} has no number yet`);
		}
		if (!live.has(tradeOfferId)) {
			ids.add(tradeOfferId);
		}
	}
	const orders = await listOf("orders", ORDERS_LIMIT, () =>
		backend.unfulfilled()
	);
	const donations = await listOf("donations", DONATIONS_LIMIT, () =>
		backend.pendingDonations()
	);
	for (const { tradeOfferId } of [...orders, ...donations]) {
		ids.add(tradeOfferId);
	}
	return ids;
}

/** The asset ids, as the bot has them now, that one offer brought. */
async function receivedWith(
	steam: UncreditedDeps["steam"],
	offerId: string
): Promise<string[]> {
	const offer = await steam.getOffer(offerId);
	if (NOTHING_CAME.has(offer.state)) {
		return [];
	}
	if (offer.state !== OfferState.Accepted) {
		throw new Error(`offer ${offerId} is in an unknown state: ${offer.state}`);
	}
	const { received, status } = await steam.getExchange(offerId);
	if (status === TradeStatus.InEscrow) {
		return [];
	}
	const ids = received.map((i) => String(i.assetid));
	if (TRADE_ROLLED_BACK.has(status)) {
		return ids; // gone again, or about to go
	}
	const before = new Set(offer.itemsToReceive.map((i) => String(i.assetid)));
	if (
		status !== TradeStatus.Complete ||
		ids.length === 0 ||
		ids.length < before.size ||
		ids.some((id) => before.has(id))
	) {
		throw new Error(
			`the items of offer ${offerId} are not known yet (trade ${tradeStatusName(status)})`
		);
	}
	return ids;
}

/** Every asset id the bot holds without a credit. Throws when it can't tell. */
export async function uncreditedItems(deps: UncreditedDeps): Promise<string[]> {
	const items: string[] = [];
	for (const offerId of await offersOf(deps)) {
		// biome-ignore lint/performance/noAwaitInLoops: one offer at a time (Steam rate limits)
		items.push(...(await receivedWith(deps.steam, offerId)));
	}
	return items;
}
