// Buying a server and what its buyer does with it later (titantf/titan#672).
// Routes: routes/servers/sponsored-shop.ts. Alchemy takes the payment; whether
// something was paid is only read there (./reconcile.ts).
//
// The row is written before Alchemy is asked, and its id names the server
// there. So a second press, a lost answer or a restart in between finds the
// same server again and never makes a second one. The player's e-mail goes to
// the checkout only: it is not stored and not logged.
import {
	type BuyServerInput,
	isPurchaseMoving,
	type ServerPurchase,
	type ServerPurchases,
	type ServerShop,
	SHOP_SERVERS_MAX,
	SHOP_UNPAID_MAX,
	shopPlaceName,
	shopPrice,
} from "@hype/contracts/sponsored-server-shop";
import {
	ServerPurchaseModel,
	type ServerPurchaseRow,
	ServerTemplateModel,
} from "@hype/db";
import { isDuplicateKeyError } from "@hype/db/lib/errors";
import { log } from "evlog";

import { errorMessage, HttpError, notFound } from "../../../../lib/errors";
import { panelCode } from "../../hosts/client";
import {
	listSponsorTemplates,
	TEMPLATE_NOT_OFFERED,
} from "../../templates/sponsor";
import {
	endRenewal,
	resumeRenewal,
	SHOP_CLOSED,
	SHOP_SOLD_OUT,
	shopProblem,
} from "./alchemy";
import { shopCatalog } from "./catalog";
import { codeOf, openFor, reopenFor, type Started } from "./checkout";
import { toPurchase } from "./dto";
import { syncPurchase, takeTicket } from "./reconcile";

export const PRICE_CHANGED = {
	code: "PRICE_CHANGED",
	description:
		"The price changed since you opened this page. Reload it to see the new price.",
	status: 409,
} as const;
const ORDER_AGAIN = {
	code: "PRICE_CHANGED",
	description:
		"The price of this server changed since you ordered it. Order it again at the new price: this order ends by itself and costs nothing.",
	status: 409,
} as const;
export const SHOP_LIMIT = {
	code: "SHOP_LIMIT",
	description: `You can have ${SHOP_SERVERS_MAX} servers at once, and ${SHOP_UNPAID_MAX} that are not paid yet. Pay for one you started, or try again later.`,
	status: 409,
} as const;
export const NOT_RENEWABLE = {
	code: "NOT_RENEWABLE",
	description:
		"The monthly payment of this server cannot be changed: it is not paid yet, or it is over.",
	status: 409,
} as const;

/** The page asks every few seconds; Alchemy is asked at most this often. */
const READ_AGAIN_MS = 10_000;
/** Most purchases one player sees in the list. */
const LIST_MAX = 100;

const refusal = ({
	code,
	description,
	status,
}: {
	code: string;
	description: string;
	status: 409;
}) => new HttpError(status, code, description);

/* ---------------------------------- shop ---------------------------------- */

const closedShop = (): ServerShop => ({
	open: false,
	places: [],
	prices: [],
	sizes: [],
	templates: [],
});

/** What can be bought now; closed without prices or without a template. */
export async function serverShop(): Promise<ServerShop> {
	if (shopProblem()) {
		return closedShop();
	}
	const [catalog, { items: templates }] = await Promise.all([
		shopCatalog().catch((error: unknown) => {
			log.warn({
				action: "servers.shop.catalog",
				message: errorMessage(error),
			});
			return null;
		}),
		listSponsorTemplates(),
	]);
	return catalog && catalog.prices.length > 0 && templates.length > 0
		? { ...catalog, open: true, templates }
		: closedShop();
}

/* ------------------------------ a new purchase ---------------------------- */

const isUnpaid = ({ payment }: Pick<ServerPurchaseRow, "payment">): boolean =>
	payment === "opening" || payment === "unpaid";

/** Refuses when `more` purchases on top of the player's own are too many. */
async function assertRoom(userId: string, more: number): Promise<void> {
	const open = await ServerPurchaseModel.find({
		payment: { $ne: "ended" },
		userId,
	})
		.select("payment")
		.lean<Pick<ServerPurchaseRow, "_id" | "payment">[]>();
	const unpaid = open.filter(isUnpaid);
	if (
		open.length + more > SHOP_SERVERS_MAX ||
		unpaid.length + more > SHOP_UNPAID_MAX
	) {
		throw refusal(SHOP_LIMIT);
	}
}

/** The same rule as on the order form and in the panel (../../templates). */
async function assertOffered(templateId: string): Promise<void> {
	const offered = await ServerTemplateModel.exists({
		_id: templateId,
		sponsorPick: true,
	});
	if (!offered) {
		throw new HttpError(
			409,
			TEMPLATE_NOT_OFFERED.code,
			"This template is not one you can pick. Choose one from the list."
		);
	}
}

/** The names of what was chosen, when it is still sold at the price shown. */
async function chosen({
	monthlyCents,
	placeId,
	sizeId,
}: BuyServerInput): Promise<{ placeName: string; sizeName: string }> {
	const { places, prices, sizes } = await shopCatalog();
	const price = shopPrice(prices, sizeId, placeId);
	if (price === null) {
		throw refusal(SHOP_SOLD_OUT);
	}
	if (price !== monthlyCents) {
		throw refusal(PRICE_CHANGED);
	}
	const place = places.find((p) => p.id === placeId);
	const size = sizes.find((s) => s.id === sizeId);
	const placeName = place ? shopPlaceName(place) : placeId;
	return {
		placeName: placeName.slice(0, 120),
		sizeName: (size?.name || sizeId).slice(0, 60),
	};
}

const findRequest = (userId: string, requestKey: string) =>
	ServerPurchaseModel.findOne({ requestKey, userId }).lean<ServerPurchaseRow>();

async function startPurchase(
	caller: { id: string; steamId: string | null },
	input: BuyServerInput,
	requestKey: string
): Promise<Started> {
	if (shopProblem()) {
		throw refusal(SHOP_CLOSED);
	}
	await assertRoom(caller.id, 1);
	await assertOffered(input.templateId);
	const names = await chosen(input);
	try {
		await ServerPurchaseModel.create({
			...names,
			monthlyCents: input.monthlyCents,
			name: input.name,
			placeId: input.placeId,
			requestKey,
			sizeId: input.sizeId,
			steamId: caller.steamId ?? "",
			templateId: input.templateId,
			userId: caller.id,
		});
	} catch (error) {
		if (!isDuplicateKeyError(error)) {
			throw error;
		}
		// The same press arrived twice at once: both go on with the one row.
		const first = await findRequest(caller.id, requestKey);
		if (!first) {
			throw error;
		}
		return { isNew: false, row: first };
	}
	const row = await findRequest(caller.id, requestKey);
	if (!row) {
		throw new Error("server purchase: row not written");
	}
	try {
		// Counted again with this row in it: of two other presses at once, the
		// one that counts last sees both. Never one too many; at worst neither.
		await assertRoom(caller.id, 0);
	} catch (error) {
		// Alchemy never heard of this row, so nothing is lost with it.
		await ServerPurchaseModel.deleteOne({
			_id: row._id,
			alchemyId: null,
			payment: "opening",
		});
		throw error;
	}
	return { isNew: true, row };
}

const needsCheckout = ({ checkoutUrl, payment }: ServerPurchaseRow): boolean =>
	payment === "opening" || (payment === "unpaid" && !checkoutUrl);

/**
 * Buy a server: the answer says where to pay. The same `requestKey` is the
 * same purchase, whatever became of it.
 */
export async function buyServer(
	caller: { id: string; steamId: string | null },
	input: BuyServerInput,
	requestKey: string
): Promise<ServerPurchase> {
	const earlier = await findRequest(caller.id, requestKey);
	const started = earlier
		? { isNew: false, row: earlier }
		: await startPurchase(caller, input, requestKey);
	return toPurchase(
		needsCheckout(started.row)
			? await openFor(started, input.email)
			: started.row
	);
}

/* ------------------------------ my purchases ------------------------------ */

/** Newest first, without the ones that were refused before any checkout. */
export async function myPurchases(userId: string): Promise<ServerPurchases> {
	const rows = await ServerPurchaseModel.find({
		$nor: [{ alchemyId: null, payment: "ended" }],
		userId,
	})
		.sort({ createdAt: -1 })
		.limit(LIST_MAX)
		.lean<ServerPurchaseRow[]>();
	return { items: rows.map(toPurchase) };
}

/** 404 for everybody but the buyer, staff included. */
async function ownRow(userId: string, id: string): Promise<ServerPurchaseRow> {
	const row = await ServerPurchaseModel.findOne({
		_id: id,
		userId,
	}).lean<ServerPurchaseRow>();
	if (!row) {
		throw notFound("Purchase not found");
	}
	return row;
}

/** Read at Alchemy again; the row as it was when that did not work. */
async function readAgain(row: ServerPurchaseRow): Promise<ServerPurchaseRow> {
	try {
		return (await syncPurchase(String(row._id))) ?? row;
	} catch (error) {
		// The job tries again each minute, so the page just shows what we know.
		log.warn({
			action: "servers.shop.read",
			code: codeOf(error) || errorMessage(error),
			purchase: String(row._id),
		});
		return row;
	}
}

/** One purchase of mine, fresh from Alchemy while it is still changing. */
export async function purchaseOf(
	userId: string,
	id: string
): Promise<ServerPurchase> {
	const row = await ownRow(userId, id);
	const age = Date.now() - (row.checkedAt?.getTime() ?? 0);
	// An overdue one runs again as soon as its payment goes through.
	const changes = isPurchaseMoving(row) || row.payment === "overdue";
	const isDue = changes && age > READ_AGAIN_MS;
	return toPurchase(isDue ? await readAgain(row) : row);
}

/**
 * A checkout that expired is made again at today's price. So a purchase with
 * another one is not paid: the player orders again and agrees to the new one.
 */
async function assertSamePrice({
	monthlyCents,
	placeId,
	sizeId,
}: ServerPurchaseRow): Promise<void> {
	const { prices } = await shopCatalog();
	const price = shopPrice(prices, sizeId, placeId);
	// Not sold to anybody new now: Alchemy says whether this one still is.
	if (price !== null && price !== monthlyCents) {
		throw refusal(ORDER_AGAIN);
	}
}

/**
 * Pay for a purchase from before. Its `checkoutUrl` works now; it is null when
 * there is nothing left to pay. Also the way on after a lost answer: then the
 * server is looked up first.
 */
export async function payPurchase(
	userId: string,
	id: string
): Promise<ServerPurchase> {
	const found = await ownRow(userId, id);
	if (!isUnpaid(found)) {
		return toPurchase(found);
	}
	if (shopProblem()) {
		throw refusal(SHOP_CLOSED);
	}
	const row = found.alchemyId ? found : await readAgain(found);
	if (!isUnpaid(row)) {
		return toPurchase(row);
	}
	await assertSamePrice(row);
	return toPurchase(await reopenFor(row));
}

/** What this player bought as the server `gameServerId`; null for nothing. */
export async function purchaseOfServer(
	userId: string,
	gameServerId: string
): Promise<ServerPurchase | null> {
	const row = await ServerPurchaseModel.findOne({ gameServerId, userId })
		.sort({ createdAt: -1 })
		.lean<ServerPurchaseRow>();
	return row ? toPurchase(row) : null;
}

/* --------------------------------- renewal -------------------------------- */

/** Alchemy's words for a plan that nobody pays yet or any more. */
const NO_RENEWAL_CODES = new Set(["invalid_state", "subscription_ended"]);

/** Stop paying each month, or take that back while the paid time still runs. */
export async function setRenewal(
	userId: string,
	id: string,
	renews: boolean
): Promise<ServerPurchase> {
	const row = await ownRow(userId, id);
	const isBought = row.payment === "paid" || row.payment === "overdue";
	if (!(isBought && row.alchemyId)) {
		throw refusal(NOT_RENEWABLE);
	}
	let cancelAtPeriodEnd: boolean;
	try {
		const change = renews ? resumeRenewal : endRenewal;
		({ cancelAtPeriodEnd } = await change(row.alchemyId));
	} catch (error) {
		throw NO_RENEWAL_CODES.has(panelCode(error))
			? refusal(NOT_RENEWABLE)
			: error;
	}
	// A read from before this change may not put the old answer back.
	await takeTicket(id);
	const kept = await ServerPurchaseModel.findOneAndUpdate(
		{ _id: row._id, payment: { $ne: "ended" } },
		{ $set: { cancelAtPeriodEnd } },
		{ returnDocument: "after" }
	).lean<ServerPurchaseRow>();
	return toPurchase(kept ?? (await ownRow(userId, id)));
}
