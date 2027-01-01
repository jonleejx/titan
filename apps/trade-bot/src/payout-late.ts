// Withdrawal offers that Steam shows after the bot gave up on them: the send had
// no answer, nothing was found for ten minutes, and the withdrawal went to staff
// (SEND_UNCLEAR), or staff took it back while it was being sent. The player may
// have the gems again by now, so a late offer never pays: it is ours, and it is
// taken back (./payout-leftovers).
//
// This run remembers the unclear sends. After a restart the backend has to say
// so: a closed withdrawal repeats a release only with the reason it has.
import type { Logger } from "pino";

import { BackendError } from "./backend";
import type { PayoutBackend, PayoutOrder } from "./payout-backend";
import { findOffers, isOfferOf, type OfferedOrder } from "./payout-match";
import type { PayoutSteam, SentOffer } from "./steam-payouts";

/** The text of every withdrawal offer; the id is the one of the order. */
const WITHDRAWAL_TEXT = /^titan\.tf withdrawal ([0-9a-f]{24})$/;
/** Reasons of a withdrawal whose offer may exist without a number. */
const GAVE_UP_REASONS = ["SEND_UNCLEAR", "STAFF"];
/** The backend lists this many open withdrawals at most. */
const OPEN_LIMIT = 100;
/** Steam tells an open offer by itself, but not one that was accepted at once. */
const LOOK_EVERY_MS = 10 * 60_000;

export interface LateOfferOptions {
	backend: Pick<
		PayoutBackend,
		"leftoverOffers" | "openPayouts" | "releasePayout"
	>;
	/** Still open at the backend: then the offer may pay it (PayoutSender.owns). */
	isOpen: (orderId: string) => boolean;
	logger: Logger;
	now: () => number;
	steam: Pick<PayoutSteam, "findSent" | "sentOffer">;
	withRetry: <T>(fn: () => Promise<T>) => Promise<T>;
}

export class LateOffers {
	private lookedAt = 0;
	private readonly options: LateOfferOptions;
	/** No withdrawals by their text or items, which never change: read once. */
	private readonly others = new Set<string>();
	/** By order id: sends of this run that had no answer. */
	private readonly unclear = new Map<string, PayoutOrder>();

	constructor(options: LateOfferOptions) {
		this.options = options;
	}

	remember(payout: PayoutOrder): void {
		this.unclear.set(payout.orderId, payout);
	}

	/** Its offer has a number: there was one send, so no other can be ours. */
	forget(orderId: string): void {
		this.unclear.delete(orderId);
	}

	private givenUp(): PayoutOrder[] {
		return [...this.unclear.values()].filter(
			(p) => !this.options.isOpen(p.orderId)
		);
	}

	private read(offerId: string): Promise<SentOffer> {
		const { steam, withRetry } = this.options;
		return withRetry(() => steam.sentOffer(offerId));
	}

	/**
	 * The withdrawal this run sent the offer for and gave up on, or null. Asks
	 * only Steam, so it also works while the backend is away.
	 */
	async remembered(offerId: string): Promise<OfferedOrder | null> {
		if (this.others.has(offerId) || this.givenUp().length === 0) {
			return null;
		}
		const offer = await this.read(offerId);
		return this.givenUp().find((p) => isOfferOf(offer, p)) ?? null;
	}

	/**
	 * The withdrawal an earlier run sent the offer for and gave up on, or null.
	 * Throws without an answer. The number goes on the order first, because only
	 * then the backend lists what the offer had to hold. `hasOffer`: this run knows
	 * the order's offer, which the backend may not have been told yet.
	 */
	async released(
		offerId: string,
		hasOffer: (orderId: string) => boolean
	): Promise<OfferedOrder | null> {
		if (this.others.has(offerId)) {
			return null;
		}
		const { backend, withRetry } = this.options;
		const offer = await this.read(offerId);
		const orderId = WITHDRAWAL_TEXT.exec(offer.message)?.[1];
		if (!orderId || offer.itemsToReceive > 0) {
			this.others.add(offerId);
			return null;
		}
		if (hasOffer(orderId)) {
			return null; // one send, one offer: this is another
		}
		// A release would close one that is still open: those are not for here.
		const { payouts } = await withRetry(() => backend.openPayouts());
		if (
			payouts.length >= OPEN_LIMIT ||
			payouts.some((p) => p.orderId === orderId) ||
			!(await this.gaveUp(orderId))
		) {
			return null;
		}
		await withRetry(() =>
			backend.releasePayout({
				offerIds: [offerId],
				orderId,
				reason: "OFFER_REFUSED",
			})
		);
		const listed = await withRetry(() => backend.leftoverOffers());
		const [own, ...others] = listed.filter((o) => o.orderId === orderId);
		if (!own || own.tradeOfferId !== offerId || others.length > 0) {
			return null;
		}
		return isOfferOf(offer, own) ? own : null;
	}

	/** Whether this closed withdrawal ended without a word about its offer. */
	private async gaveUp(orderId: string): Promise<boolean> {
		const { backend, withRetry } = this.options;
		for (const reason of GAVE_UP_REASONS) {
			try {
				// biome-ignore lint/performance/noAwaitInLoops: the second only after a no to the first
				await withRetry(() => backend.releasePayout({ orderId, reason }));
				return true;
			} catch (error) {
				if (!(error instanceof BackendError && error.status === 409)) {
					throw error;
				}
			}
		}
		return false;
	}

	/** Every ten minutes: late offers of this run's unclear sends. Never throws. */
	async look(): Promise<{ offerId: string; order: OfferedOrder }[]> {
		const { logger, now, steam } = this.options;
		const waiting = this.givenUp();
		if (waiting.length === 0 || now() - this.lookedAt < LOOK_EVERY_MS) {
			return [];
		}
		this.lookedAt = now();
		const late: { offerId: string; order: OfferedOrder }[] = [];
		for (const order of waiting) {
			try {
				// biome-ignore lint/performance/noAwaitInLoops: one list at a time (Steam rate limits)
				const found = await findOffers(steam, order);
				const offer = found.find((o) => isOfferOf(o, order));
				if (offer) {
					late.push({ offerId: offer.id, order });
				}
			} catch (error) {
				const { orderId } = order;
				logger.warn({ err: error, orderId }, "late offers not looked for");
			}
		}
		return late;
	}
}
