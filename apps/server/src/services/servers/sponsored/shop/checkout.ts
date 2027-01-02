// The checkout of a purchase (titantf/titan#672): ask Alchemy for it, find the
// server again when the answer got lost, and store where to pay. ./purchases.ts
// wrote the row before, and its id names the server at Alchemy.
//
// The player's e-mail only passes through: it is not stored and not logged.
import { SHOP_SLOTS } from "@hype/contracts/sponsored-server-shop";
import { ServerPurchaseModel, type ServerPurchaseRow } from "@hype/db";

import { isDomainError } from "../../../../lib/errors";
import { absoluteSiteUrl } from "../../../../lib/site";
import {
	findShopServer,
	openCheckout,
	reopenCheckout,
	SHOP_BUSY,
	SHOP_CLOSED,
	SHOP_PAUSED,
	SHOP_SOLD_OUT,
	shopError,
} from "./alchemy";
import { ended } from "./payment";
import { syncPurchase, takeTicket } from "./reconcile";

export interface Started {
	/** False: it was there before, and Alchemy may know it already. */
	isNew: boolean;
	row: ServerPurchaseRow;
}

type Checkout = Awaited<ReturnType<typeof openCheckout>>;

export const codeOf = (error: unknown): string =>
	isDomainError(error) ? error.code : "";

/** Everything but the e-mail comes from the row: a retry sends the same. */
function askCheckout(row: ServerPurchaseRow, email: string): Promise<Checkout> {
	const id = String(row._id);
	const page = absoluteSiteUrl(`/servers/sponsored/purchases/${id}`);
	return openCheckout({
		cancelUrl: page,
		email: email.trim().toLowerCase(),
		location: row.placeId,
		name: row.name,
		planId: row.sizeId,
		ref: id,
		// Only what the page says while the payment is not confirmed yet.
		successUrl: `${page}?paid=1`,
		variables: {
			SRCDS_HOSTNAME: row.name,
			SRCDS_MAXPLAYERS: String(SHOP_SLOTS),
		},
	});
}

/**
 * The checkout of a purchase. When the answer got lost, the server is looked
 * up by its purchase: once it is there, asking again gives its checkout.
 */
async function checkoutOf(
	row: ServerPurchaseRow,
	email: string
): Promise<Checkout> {
	try {
		return await askCheckout(row, email);
	} catch (error) {
		if (codeOf(error) !== SHOP_BUSY.code) {
			throw error;
		}
		const server = await findShopServer(String(row._id)).catch(() => null);
		if (!server) {
			throw error;
		}
		if (server.status !== "pending_payment") {
			return { checkoutUrl: null, server };
		}
		// The server exists, so no answer to this one is a refusal any more.
		return await askCheckout(row, email).catch(() => {
			throw error;
		});
	}
}

/** Store where to pay. A purchase that is paid by now stays as it is. */
async function keepCheckout(
	id: string,
	checkoutUrl: string,
	alchemyId: string
): Promise<ServerPurchaseRow | null> {
	// A read from before this checkout may not store its answer any more.
	await takeTicket(id);
	const kept = await ServerPurchaseModel.findOneAndUpdate(
		{ _id: id, payment: { $in: ["opening", "unpaid"] } },
		{ $set: { alchemyId, checkoutUrl, payment: "unpaid" } },
		{ returnDocument: "after" }
	).lean<ServerPurchaseRow>();
	return (
		kept ?? (await ServerPurchaseModel.findById(id).lean<ServerPurchaseRow>())
	);
}

/**
 * Whether Alchemy said no and has no server of this purchase. It looks for an
 * earlier server before it checks the stock, so "sold out" always means that.
 */
function isRefused(error: unknown, isNew: boolean): boolean {
	const code = codeOf(error);
	return (
		code === SHOP_SOLD_OUT.code ||
		(isNew && (code === SHOP_CLOSED.code || code === SHOP_PAUSED.code))
	);
}

/**
 * Open the checkout of a purchase and store it. A clear no from Alchemy ends
 * the purchase; after a lost answer it waits for the next press or the job.
 */
export async function openFor(
	{ isNew, row }: Started,
	email: string
): Promise<ServerPurchaseRow> {
	const id = String(row._id);
	let checkout: Checkout;
	try {
		checkout = await checkoutOf(row, email);
	} catch (error) {
		if (isRefused(error, isNew)) {
			await ServerPurchaseModel.updateOne(
				{ _id: row._id, alchemyId: null, payment: "opening" },
				{ $set: ended(row, new Date()) }
			);
		}
		throw error;
	}
	const { checkoutUrl, server } = checkout;
	const now = checkoutUrl
		? await keepCheckout(id, checkoutUrl, server.id)
		: await syncPurchase(id);
	return now ?? row;
}

/**
 * A payment page that works now, for a purchase that waits for its payment:
 * the one from before may have expired.
 */
export async function reopenFor(
	row: ServerPurchaseRow
): Promise<ServerPurchaseRow> {
	const id = String(row._id);
	if (!row.alchemyId) {
		// Alchemy has not answered about this purchase at all yet.
		throw shopError(SHOP_BUSY);
	}
	const checkoutUrl = await reopenCheckout(row.alchemyId, id);
	const now = checkoutUrl
		? await keepCheckout(id, checkoutUrl, row.alchemyId)
		: await syncPurchase(id);
	return now ?? row;
}
