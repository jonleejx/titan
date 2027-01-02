// What the state of a server at Alchemy means for its purchase
// (titantf/titan#672). Only rules, no reads and no writes: ./reconcile.ts
// reads the server and stores what comes out of here.
import { SHOP_CHECKOUT_HOURS } from "@hype/contracts/sponsored-server-shop";
import type { ServerPurchaseRow } from "@hype/db";

import type { ShopServer } from "./alchemy";

const MINUTE_MS = 60_000;
const DAY_MS = 86_400_000;
/** The owner keeps the panel this long after the paid time, to pay late. */
const GRACE_MS = 3 * DAY_MS;
/** A month, for a paid server whose end Alchemy did not say. */
const MONTH_MS = 31 * DAY_MS;
/**
 * A stopped server that nobody paid again for this long is over. Alchemy does
 * not say whether it can still be paid: after a refund it never can.
 */
const OVERDUE_MAX_MS = 30 * DAY_MS;
/** Longer than any request that could still make the server at Alchemy. */
const OPENING_MAX_MS = 10 * MINUTE_MS;

/** Alchemy did not find a paid server: the key is wrong, or it was deleted. */
export const SERVER_NOT_FOUND =
	"We cannot find this server right now. Staff can see this.";

/** Every status of a server somebody pays for. */
const RUNNING = new Set([
	"active",
	"error",
	"hibernated",
	"hibernating",
	"installing",
	"provisioning",
	"queued",
	"unreachable",
	"waking",
]);

export type PurchaseChange = Partial<
	Omit<ServerPurchaseRow, "_id" | "createdAt" | "updatedAt" | "userId">
>;

/** When the owner's sponsor row ends: the paid time and three more days. */
export const graceEnd = (row: ServerPurchaseRow): Date =>
	new Date(
		(row.paidUntil?.getTime() ?? row.createdAt.getTime() + MONTH_MS) + GRACE_MS
	);

/** Whether the owner still has the server on Titan. */
export const isLive = (row: ServerPurchaseRow, now: Date): boolean =>
	(row.payment === "paid" || row.payment === "overdue") && graceEnd(row) > now;

/** Starts the setup (./setup.ts) from its first step. */
export const setupStart = (now: Date) =>
	({
		setup: "machine",
		setupAttempts: 0,
		setupMessage: "",
		setupRequestedAt: now,
	}) as const;

const ageOf = (row: ServerPurchaseRow, now: Date): number =>
	now.getTime() - row.createdAt.getTime();

/** Nobody paid within the time a checkout has. */
export const isTooLate = (row: ServerPurchaseRow, now: Date): boolean =>
	ageOf(row, now) > SHOP_CHECKOUT_HOURS * 60 * MINUTE_MS;

const wasPaid = (row: ServerPurchaseRow): boolean =>
	row.payment === "paid" || row.payment === "overdue" || row.paidUntil !== null;

const dateOf = (value: string | null | undefined): Date | null => {
	const date = value ? new Date(value) : null;
	return date && !Number.isNaN(date.getTime()) ? date : null;
};

/** The purchase is over; nothing changes for one that already is. */
export const ended = (row: ServerPurchaseRow, now: Date): PurchaseChange =>
	row.payment === "ended"
		? {}
		: {
				checkoutUrl: null,
				endedAt: now,
				endReason: wasPaid(row) ? "over" : "unpaid",
				payment: "ended",
			};

/**
 * Paid. An ended purchase opens again: the payment came after we gave it up.
 * Its token is gone by then, so it is set up again as well.
 */
function running(
	row: ServerPurchaseRow,
	{ billing }: ShopServer,
	now: Date
): PurchaseChange {
	const starts = row.setup === "waiting" || row.payment === "ended";
	const found = row.setupMessage === SERVER_NOT_FOUND;
	return {
		cancelAtPeriodEnd: billing?.cancelAtPeriodEnd === true,
		checkoutUrl: null,
		endedAt: null,
		endReason: null,
		paidUntil: dateOf(billing?.currentPeriodEnd) ?? row.paidUntil,
		payment: "paid",
		...(found ? { setupMessage: "" } : {}),
		...(starts ? setupStart(now) : {}),
	};
}

/**
 * Alchemy stopped the server: a renewal failed, the money went back or the
 * plan ended. The paid time ends now at the latest. Alchemy may already say a
 * later end, of the month that was not paid.
 */
function stopped(
	row: ServerPurchaseRow,
	{ billing }: ShopServer,
	now: Date
): PurchaseChange {
	if (row.payment === "ended") {
		return {};
	}
	const stored = row.paidUntil?.getTime() ?? now.getTime();
	const paidUntil = new Date(Math.min(stored, now.getTime()));
	const ends = billing?.cancelAtPeriodEnd ?? row.cancelAtPeriodEnd;
	const planEnd = dateOf(billing?.currentPeriodEnd) ?? paidUntil;
	const over =
		(ends && planEnd <= now) ||
		now.getTime() - paidUntil.getTime() > OVERDUE_MAX_MS;
	return {
		cancelAtPeriodEnd: ends,
		checkoutUrl: null,
		paidUntil,
		payment: "overdue",
		...(over ? ended({ ...row, paidUntil }, now) : {}),
	};
}

/**
 * Alchemy knows no such server. It says the same for every server when the key
 * is wrong, so a paid one ends only after its paid time.
 */
function notFound(row: ServerPurchaseRow, now: Date): PurchaseChange {
	if (row.payment === "ended") {
		return {};
	}
	if (wasPaid(row)) {
		if (graceEnd(row) <= now) {
			return ended(row, now);
		}
		// A stopped setup keeps the words that say why.
		return row.setup === "failed" ? {} : { setupMessage: SERVER_NOT_FOUND };
	}
	const neverMade = row.payment === "opening" && row.alchemyId === null;
	const givenUp = neverMade
		? ageOf(row, now) > OPENING_MAX_MS
		: isTooLate(row, now);
	return givenUp ? ended(row, now) : {};
}

/** Whether this is a server nobody paid for in time: the only kind we delete. */
export const isGivenUp = (
	row: ServerPurchaseRow,
	server: ShopServer | null,
	now: Date
): server is ShopServer =>
	server?.status === "pending_payment" && !wasPaid(row) && isTooLate(row, now);

/** What to store about a purchase after Alchemy was asked; `{}` for nothing. */
export function purchaseChange(
	row: ServerPurchaseRow,
	server: ShopServer | null,
	now: Date
): PurchaseChange {
	if (!server) {
		return notFound(row, now);
	}
	const status = server.status ?? "";
	const known = { alchemyId: server.id };
	if (RUNNING.has(status)) {
		return { ...known, ...running(row, server, now) };
	}
	if (status === "suspended") {
		return { ...known, ...stopped(row, server, now) };
	}
	if (status === "deleting" || status === "deleted") {
		return { ...known, ...ended(row, now) };
	}
	if (status === "pending_payment" && row.payment === "opening") {
		return { ...known, payment: "unpaid" };
	}
	// An unknown status says nothing about the payment.
	return known;
}
