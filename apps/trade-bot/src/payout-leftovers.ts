// Offers that carry the text of a withdrawal but do not pay it: the backend
// refused them, they turned up next to the order, or Steam showed them after the
// bot had given up on the send (./payout-late). Each one is reported to the
// backend (staff see it on the order), cancelled while it is open, and looked at
// again on every tick until Steam shows that it is closed.
import type { Logger } from "pino";

import { BackendError, isRetryable } from "./backend";
import { audit } from "./logger";
import type {
	LeftoverOffer,
	PayoutBackend,
	PayoutOrder,
} from "./payout-backend";
import { type LateOfferOptions, LateOffers } from "./payout-late";
import { isOfferOf, type OfferedOrder } from "./payout-match";
import type { AlertFn } from "./processor";
import type { PayoutSteam } from "./steam-payouts";
import { stateName } from "./trade-wait";
import { OfferState } from "./validator";

interface Entry {
	done: boolean;
	escrowTold: boolean;
	order: OfferedOrder;
	/** This bot made it; unknown until Steam was asked. */
	ours: boolean | undefined;
	reason: string;
	reported: boolean;
}

export interface LeftoverInput {
	offerId: string;
	order: OfferedOrder;
	ours: boolean;
	reason: string;
	/** The backend has the offer id already. */
	reported: boolean;
}

export class LeftoverOffers {
	private readonly alert: AlertFn;
	private readonly backend: PayoutBackend;
	private readonly entries = new Map<string, Entry>();
	private readonly late: LateOffers;
	/** What the backend listed after the start; null until it answered. */
	private listed: LeftoverOffer[] | null = null;
	private readonly log: Logger;
	private readonly steam: PayoutSteam;

	constructor(
		options: LateOfferOptions & {
			alert: AlertFn;
			backend: PayoutBackend;
			steam: PayoutSteam;
		}
	) {
		this.alert = options.alert;
		this.backend = options.backend;
		this.late = new LateOffers(options);
		this.log = options.logger;
		this.steam = options.steam;
	}

	/** Steam did not say whether the offer of this withdrawal exists. */
	unclear(payout: PayoutOrder): void {
		this.late.remember(payout);
	}

	/** The offer of this withdrawal was found. */
	found(orderId: string): void {
		this.late.forget(orderId);
	}

	add(input: LeftoverInput): void {
		this.late.forget(input.order.orderId);
		this.entries.set(input.offerId, {
			done: false,
			escrowTold: false,
			order: input.order,
			ours: input.ours,
			reason: input.reason,
			reported: input.reported,
		});
	}

	/** Whether this offer is one that the bot made itself and is taking back. */
	async ours(offerId: string): Promise<boolean> {
		try {
			let entry = this.entries.get(offerId);
			if (!entry) {
				// Before the first question to the backend: it may be away.
				const order = await this.late.remembered(offerId);
				if (order) {
					return await this.takeBack(offerId, order, false);
				}
				await this.load();
				entry = this.entries.get(offerId);
			}
			if (!entry) {
				const order = await this.late.released(offerId, (id) =>
					this.hasOffer(id)
				);
				return order !== null && (await this.takeBack(offerId, order, true));
			}
			entry.ours ??= isOfferOf(
				await this.steam.sentOffer(offerId),
				entry.order
			);
			return entry.ours;
		} catch (error) {
			this.log.error({ err: error, offerId }, "sent offer not verified");
			return false;
		}
	}

	/** Whether an offer of this withdrawal is known here; another is not ours. */
	private hasOffer(orderId: string): boolean {
		return [...this.entries.values()].some(
			(entry) => entry.order.orderId === orderId
		);
	}

	/** A late offer: staff hear of it once, and it is closed from here on. */
	private addLate(
		offerId: string,
		order: OfferedOrder,
		reported: boolean
	): void {
		if (this.entries.get(offerId)?.ours !== undefined) {
			return; // Steam named it twice
		}
		this.add({ offerId, order, ours: true, reason: "OFFER_REFUSED", reported });
		this.alarm("payout.found_late", {
			orderId: order.orderId,
			tradeOfferId: offerId,
		});
	}

	/** Closes a late offer now, not on the next tick: nobody may accept it. */
	private async takeBack(
		offerId: string,
		order: OfferedOrder,
		reported: boolean
	): Promise<true> {
		this.addLate(offerId, order, reported);
		const entry = this.entries.get(offerId);
		if (entry) {
			await this.close(offerId, entry);
		}
		return true;
	}

	/** Report and close what is still open. Never throws. */
	async run(): Promise<void> {
		try {
			await this.load();
		} catch (error) {
			this.log.warn({ err: error }, "leftover offers not loaded");
		}
		for (const { offerId, order } of await this.late.look()) {
			this.addLate(offerId, order, false);
		}
		for (const [offerId, entry] of this.entries) {
			// biome-ignore lint/performance/noAwaitInLoops: one offer at a time (Steam rate limits)
			await this.report(offerId, entry);
			await this.close(offerId, entry);
		}
	}

	private alarm(event: string, fields: Record<string, unknown>): void {
		audit(this.log, event, { ...fields, alert: true });
		this.alert(event, fields);
	}

	/** Once after a start: the ones an earlier run did not finish. */
	private async load(): Promise<void> {
		if (this.listed) {
			return;
		}
		this.listed = await this.backend.leftoverOffers();
		for (const { tradeOfferId, ...order } of this.listed) {
			if (!this.entries.has(tradeOfferId)) {
				this.entries.set(tradeOfferId, {
					done: false,
					escrowTold: false,
					order,
					ours: undefined,
					reason: "",
					reported: true,
				});
			}
		}
	}

	private async report(offerId: string, entry: Entry): Promise<void> {
		if (entry.reported) {
			return;
		}
		const { orderId } = entry.order;
		try {
			await this.backend.releasePayout({
				offerIds: [offerId],
				orderId,
				reason: entry.reason,
			});
			entry.reported = true;
		} catch (error) {
			if (isRetryable(error)) {
				this.log.warn({ err: error, offerId, orderId }, "offer not reported");
				return; // on the next tick
			}
			entry.reported = true;
			this.alarm("payout.offer_not_recorded", {
				code: error instanceof BackendError ? error.code : undefined,
				orderId,
				tradeOfferId: offerId,
			});
		}
	}

	private async close(offerId: string, entry: Entry): Promise<void> {
		if (entry.done) {
			return;
		}
		const fields = { orderId: entry.order.orderId, tradeOfferId: offerId };
		try {
			const { state } = await this.steam.sentOffer(offerId);
			if (entry.done) {
				return; // another look was faster
			}
			if (
				state === OfferState.Active ||
				state === OfferState.CreatedNeedsConfirmation
			) {
				// Not done yet: the next look has to show that it is closed.
				await this.steam.cancelSentOffer(offerId);
				audit(this.log, "payout.cancelled", fields);
				return;
			}
			if (state === OfferState.InEscrow) {
				if (!entry.escrowTold) {
					entry.escrowTold = true;
					this.alarm("payout.leftover_in_escrow", fields);
				}
				return;
			}
			entry.done = true;
			if (state === OfferState.Accepted) {
				this.alarm("payout.leftover_accepted", fields);
				return;
			}
			audit(this.log, "payout.leftover_closed", {
				...fields,
				state: stateName(state),
			});
		} catch (error) {
			this.log.warn({ ...fields, err: error }, "offer not cancelled yet");
		}
	}
}
