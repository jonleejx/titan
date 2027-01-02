/**
 * Buying a sponsored server (`/api/servers/sponsored/shop` and `/purchases`,
 * titantf/titan#672): the player picks a size, a place and a template, pays at
 * Alchemy's checkout each month, and Titan sets the server up by itself.
 *
 * Alchemy takes the payment and Titan's account there owns the machine; a row
 * here says who bought it. No zod: the web screens import this file.
 */
import type { SponsorTemplate } from "./staff-server-templates";

export const SHOP_SERVER_NAME_MIN = 3;
/** What Alchemy allows. */
export const SHOP_SERVER_NAME_MAX = 48;
/** Servers a player can have at once, and checkouts they can leave open. */
export const SHOP_SERVERS_MAX = 5;
export const SHOP_UNPAID_MAX = 3;
/** A checkout nobody paid is given up after this many hours. */
export const SHOP_CHECKOUT_HOURS = 24;
/** Every bought server starts with this many slots: MvM needs them for robots. */
export const SHOP_SLOTS = 32;

/* ---------------------------------- shop ---------------------------------- */

export interface ShopSize {
	/** Alchemy's plan id. */
	id: string;
	memoryMb: number;
	name: string;
	vcpu: number;
}

export interface ShopPlace {
	city: string;
	country: string;
	/** Alchemy's location id. */
	id: string;
}

/** "Helsinki, Finland"; a city that is its own country is named once. */
export const shopPlaceName = ({
	city,
	country,
}: Pick<ShopPlace, "city" | "country">): string =>
	city === country ? city : `${city}, ${country}`;

/** What a size costs each month in a place. A pair that is not here is not sold. */
export interface ShopPrice {
	/** USD cents. */
	monthlyCents: number;
	placeId: string;
	sizeId: string;
}

/** GET /api/servers/sponsored/shop. */
export interface ServerShop {
	/** False: nothing can be bought here now; the order form takes requests. */
	open: boolean;
	places: ShopPlace[];
	prices: ShopPrice[];
	/** Cheapest first. */
	sizes: ShopSize[];
	templates: SponsorTemplate[];
}

export const shopPrice = (
	prices: readonly ShopPrice[],
	sizeId: string,
	placeId: string
): number | null =>
	prices.find((p) => p.sizeId === sizeId && p.placeId === placeId)
		?.monthlyCents ?? null;

/** POST /api/servers/sponsored/purchases, with an `Idempotency-Key`. */
export interface BuyServerInput {
	/** For the receipt. It goes to the checkout and is not kept by Titan. */
	email: string;
	/** What the page showed; another price now is refused (`PRICE_CHANGED`). */
	monthlyCents: number;
	name: string;
	placeId: string;
	sizeId: string;
	templateId: string;
}

/* -------------------------------- purchases ------------------------------- */

/**
 * `opening`: Alchemy has not answered yet. `unpaid`: its checkout is open.
 * `overdue`: a renewal failed and the server is stopped until it is paid.
 * `ended`: over, for the reason in `endReason`.
 */
export const PURCHASE_PAYMENTS = [
	"opening",
	"unpaid",
	"paid",
	"overdue",
	"ended",
] as const;
export type PurchasePayment = (typeof PURCHASE_PAYMENTS)[number];

/** `unpaid`: nobody paid in time. `over`: the paid time ended or it was deleted. */
export const PURCHASE_END_REASONS = ["unpaid", "over"] as const;
export type PurchaseEndReason = (typeof PURCHASE_END_REASONS)[number];

/** The setup of a paid server, in this order. */
export const PURCHASE_SETUP_STATES = [
	/** Nothing to do before the payment. */
	"waiting",
	/** Alchemy makes the machine and downloads TF2. */
	"machine",
	/** SourceMod, the Titan plugins and the server's token are put on it. */
	"installing",
	/** The game starts again and has to report to Titan. */
	"starting",
	"ready",
	"failed",
] as const;
export type PurchaseSetupState = (typeof PURCHASE_SETUP_STATES)[number];

export const PURCHASE_SETUP_LABELS: Record<PurchaseSetupState, string> = {
	failed: "Setup stopped",
	installing: "Installing plugins",
	machine: "Downloading TF2",
	ready: "Ready",
	starting: "Starting the game",
	waiting: "Waiting for the payment",
};

/** Something is still going to change by itself. */
export const isPurchaseMoving = (
	p: Pick<ServerPurchase, "payment" | "setup">
): boolean =>
	p.payment === "opening" ||
	p.payment === "unpaid" ||
	(p.payment === "paid" && p.setup !== "ready" && p.setup !== "failed");

/** One bought server, as its owner sees it. */
export interface ServerPurchase {
	/** True: it ends with the paid time instead of renewing. */
	cancelAtPeriodEnd: boolean;
	/** Where to pay; only while `payment` is `unpaid`. */
	checkoutUrl: string | null;
	createdAt: string;
	endedAt: string | null;
	endReason: PurchaseEndReason | null;
	id: string;
	monthlyCents: number;
	name: string;
	/** End of the paid time; null before the first payment. */
	paidUntil: string | null;
	payment: PurchasePayment;
	/** "City, Country". */
	place: string;
	/** Registry id, the `:id` of the owner's panel; null until it has one. */
	serverId: string | null;
	setup: PurchaseSetupState;
	/** What the setup does or what went wrong, in words; "" for nothing. */
	setupMessage: string;
	size: string;
}

/** GET /api/servers/sponsored/purchases, newest first. */
export interface ServerPurchases {
	items: ServerPurchase[];
}

/** GET /api/servers/admin/sponsored-purchases: what staff see. */
export interface StaffServerPurchase extends ServerPurchase {
	alchemyId: string | null;
	ownerAvatar: string;
	ownerId: string;
	ownerName: string;
	ownerSteamId: string;
}

export interface StaffServerPurchases {
	items: StaffServerPurchase[];
	page: number;
	pageSize: number;
	/** Why nothing can be bought now, in words; null while selling is on. */
	problem: string | null;
	total: number;
}

export const STAFF_PURCHASE_FILTERS = ["current", "ended", "problem"] as const;
export type StaffPurchaseFilter = (typeof STAFF_PURCHASE_FILTERS)[number];
