// Everything the shop asks Alchemy (titantf/titan#672): open a checkout for a
// player, read a sold server again, stop or resume its renewal, and check that
// a message about it really came from Alchemy. Alchemy takes the payment and
// Titan's account there owns the machine, so the player only sees a checkout.
//
//   SPONSORED_SALES=on      sell servers; anything else closes the shop, and
//                           servers bought before keep working
//   ALCHEMY_API_URL         https origin of Alchemy
//   ALCHEMY_SHOP_API_KEY    the key that sells (../../hosts/targets.ts): an
//                           operator's partner key with `ownerKey`, our site
//                           in `returnOrigins`, and the owner's `billing` (a
//                           new payment page) and `delete` (unpaid servers)
//   ALCHEMY_WEBHOOK_SECRET  signs Alchemy's messages (production: both as
//                           ..._FILE)
//
// The player's e-mail only passes through to the checkout. It, the checkout
// address and the key are never logged.
import { createHmac, timingSafeEqual } from "node:crypto";
import { log } from "evlog";

import { HttpError, isDomainError } from "../../../../lib/errors";
import {
	HOST_REFUSED,
	hostCall,
	panelCall,
	panelCode,
} from "../../hosts/client";
import {
	type Env,
	type HostTarget,
	panelOrigin,
	shopPanel,
	shopTarget,
} from "../../hosts/targets";

const GAME = "tf2";
/** The status of a server nobody has paid for yet. */
const UNPAID = "pending_payment";
/** Alchemy opens the payment with another company before it answers. */
const PAYMENT_TIMEOUT_MS = 60_000;

export const SHOP_CLOSED = {
	code: "SHOP_CLOSED",
	description: "Servers cannot be bought here right now.",
	status: 409,
} as const;
export const SHOP_SOLD_OUT = {
	code: "SHOP_SOLD_OUT",
	description:
		"This size is sold out in this place right now. Pick another size or another place.",
	status: 409,
} as const;
export const SHOP_PAUSED = {
	code: "SHOP_PAUSED",
	description:
		"No new servers can be bought right now. You were not charged. Please try again later.",
	status: 503,
} as const;
export const SHOP_BUSY = {
	code: "SHOP_BUSY",
	description:
		"The payment service did not answer as expected. Please try again in a minute.",
	status: 503,
} as const;

/** Paid at the checkout, but not confirmed to Alchemy yet. */
export const PAYMENT_PROCESSING = {
	code: "PAYMENT_PROCESSING",
	description:
		"Your payment is being checked. This page changes by itself as soon as it went through.",
	status: 409,
} as const;

type ShopError =
	| typeof PAYMENT_PROCESSING
	| typeof SHOP_BUSY
	| typeof SHOP_CLOSED
	| typeof SHOP_PAUSED
	| typeof SHOP_SOLD_OUT;

export const shopError = ({ code, description, status }: ShopError) =>
	new HttpError(status, code, description);

/** The fields of an Alchemy server that Titan uses. */
export interface ShopServer {
	billing?: {
		cancelAtPeriodEnd?: boolean;
		currentPeriodEnd?: string | null;
	};
	connectAddress?: string | null;
	externalRef?: string;
	gameId?: string;
	id: string;
	name?: string;
	status?: string;
	statusMessage?: string | null;
}

/* -------------------------------- settings -------------------------------- */

/** Why nothing can be bought, in words for staff; null while the shop is open. */
export function shopProblem(env: Env = process.env): string | null {
	if (env.SPONSORED_SALES?.trim().toLowerCase() !== "on") {
		return "Selling is switched off (SPONSORED_SALES is not on).";
	}
	if (!panelOrigin(env.ALCHEMY_API_URL)) {
		return "The address of Alchemy is not set (ALCHEMY_API_URL).";
	}
	if (!env.ALCHEMY_SHOP_API_KEY?.trim()) {
		return "The key that sells servers is not set (ALCHEMY_SHOP_API_KEY).";
	}
	if (!shopPanel(env)) {
		return "The key that sells servers is the key of the live or the test servers. It needs its own key (ALCHEMY_SHOP_API_KEY).";
	}
	if (!env.ALCHEMY_WEBHOOK_SECRET?.trim()) {
		return "The secret of Alchemy's messages is not set (ALCHEMY_WEBHOOK_SECRET).";
	}
	return null;
}

/** The selling account; throws when its key is gone, never "no such server". */
function panelNow(): Pick<HostTarget, "baseUrl" | "token"> {
	const panel = shopPanel(process.env);
	if (!panel) {
		throw shopError(SHOP_CLOSED);
	}
	return panel;
}

/** One sold server; null for an id that cannot be one. */
function targetNow(id: string): HostTarget | null {
	panelNow();
	return shopTarget(process.env, id);
}

/* --------------------------------- buying --------------------------------- */

/** Nothing of this size is for sale in this place now. */
const SOLD_OUT_CODES = new Set([
	"capacity_unavailable",
	"plan_not_sellable",
	"sale_paused",
]);
/** Alchemy or Titan's account there sells nothing now; staff have to look. */
const PAUSED_CODES = new Set([
	"bad_request",
	"billing_disabled",
	"billing_not_configured",
	"consent_required",
	"deletion_pending",
	"forbidden",
	"payment_required",
	"starts_paused",
	"unauthorized",
]);

/**
 * A failed checkout in words for the player. `SHOP_BUSY` is also every answer
 * that got lost: Alchemy may have made the server, so look for it
 * (`findShopServer`) before giving up on the purchase.
 */
function checkoutError(error: unknown, ref: string): unknown {
	if (!isDomainError(error)) {
		return error;
	}
	const code = panelCode(error);
	if (SOLD_OUT_CODES.has(code)) {
		return shopError(SHOP_SOLD_OUT);
	}
	// The code only: the message could repeat what the player typed.
	log.warn({
		action: "servers.shop.checkout",
		code: code || error.code,
		purchase: ref,
	});
	return shopError(PAUSED_CODES.has(code) ? SHOP_PAUSED : SHOP_BUSY);
}

/** The browser goes wherever this says, so only an https page is passed on. */
function payPage(raw: string): string {
	if (URL.canParse(raw) && new URL(raw).protocol === "https:") {
		return raw;
	}
	throw shopError(SHOP_BUSY);
}

/**
 * Make the server at Alchemy and open its checkout. The same input gives the
 * same server and its open checkout again; `checkoutUrl` is null once it is
 * paid. Another e-mail, name or address for the same `ref` is refused.
 */
export async function openCheckout(input: {
	cancelUrl: string;
	email: string;
	location: string;
	name: string;
	planId: string;
	ref: string;
	successUrl: string;
	variables: Record<string, string>;
}): Promise<{ checkoutUrl: string | null; server: ShopServer }> {
	if (shopProblem()) {
		throw shopError(SHOP_CLOSED);
	}
	const { email, ref, ...rest } = input;
	try {
		const made = await panelCall<{
			checkoutUrl?: string | null;
			server: ShopServer;
		}>(panelNow(), "POST", "/partner/servers", {
			idempotencyKey: `titan-${ref}`,
			json: {
				...rest,
				customerEmail: email,
				externalRef: ref,
				gameId: GAME,
			},
			timeoutMs: PAYMENT_TIMEOUT_MS,
		});
		return {
			checkoutUrl: made.checkoutUrl ? payPage(made.checkoutUrl) : null,
			server: made.server,
		};
	} catch (error) {
		throw checkoutError(error, ref);
	}
}

/**
 * Where to pay for a server that waits for its payment: its open checkout, or
 * a new one when that expired. It goes to the e-mail Alchemy has from before.
 * Null when the server does not wait for a payment any more.
 */
export async function reopenCheckout(
	id: string,
	ref: string
): Promise<string | null> {
	const target = shopProblem() ? null : targetNow(id);
	if (!target) {
		throw shopError(SHOP_CLOSED);
	}
	try {
		const { checkoutUrl } = await hostCall<{ checkoutUrl: string }>(
			target,
			"POST",
			"/checkout",
			{ timeoutMs: PAYMENT_TIMEOUT_MS }
		);
		return payPage(checkoutUrl);
	} catch (error) {
		const code = panelCode(error);
		if (code === "invalid_state") {
			return null;
		}
		throw code === "payment_processing"
			? shopError(PAYMENT_PROCESSING)
			: checkoutError(error, ref);
	}
}

/* --------------------------------- reading -------------------------------- */

/** The server of a purchase, for when the answer to the checkout got lost. */
export async function findShopServer(ref: string): Promise<ShopServer | null> {
	const { servers } = await panelCall<{ servers: ShopServer[] }>(
		panelNow(),
		"GET",
		"/servers",
		{ query: { externalRef: ref } }
	);
	// Newest first. Checked again: another purchase's server is never the answer.
	return (
		servers.find((s) => s.externalRef === undefined || s.externalRef === ref) ??
		null
	);
}

/** Alchemy's own word for it: a 404 of a wrong address proves nothing. */
const isGone = (error: unknown) => panelCode(error) === "not_found";

/**
 * A sold server as it is now; null when it is gone. Any other failure is
 * thrown, so an Alchemy that is down never looks like a deleted server.
 */
export async function readShopServer(id: string): Promise<ShopServer | null> {
	const target = targetNow(id);
	if (!target) {
		return null;
	}
	try {
		const server = await hostCall<ShopServer>(target, "GET", "");
		return server.status === "deleted" ? null : server;
	} catch (error) {
		if (isGone(error)) {
			return null;
		}
		throw error;
	}
}

/* --------------------------------- changes -------------------------------- */

interface Renewal {
	cancelAtPeriodEnd: boolean;
	currentPeriodEnd: string | null;
}

async function changeRenewal(
	id: string,
	action: "cancel" | "resume"
): Promise<Renewal> {
	const { cancelAtPeriodEnd, currentPeriodEnd } = await panelCall<Renewal>(
		panelNow(),
		"POST",
		`/partner/servers/${encodeURIComponent(id)}/${action}`,
		{ timeoutMs: PAYMENT_TIMEOUT_MS }
	);
	return { cancelAtPeriodEnd, currentPeriodEnd };
}

/**
 * Stop paying for a server: it runs until the end of the paid time. Alchemy's
 * refusals come as `HOST_REFUSED` with `panelCode` `invalid_state` (not paid
 * yet) or `subscription_ended`.
 */
export const endRenewal = (id: string): Promise<Renewal> =>
	changeRenewal(id, "cancel");

/** Pay for it each month again. */
export const resumeRenewal = (id: string): Promise<Renewal> =>
	changeRenewal(id, "resume");

/**
 * Delete a server nobody paid for. Read first, because a paid one holds a
 * player's server: that is refused, whatever the caller believes.
 */
export async function deleteUnpaid(id: string): Promise<void> {
	const server = await readShopServer(id);
	const target = targetNow(id);
	if (!(server && target)) {
		return;
	}
	if (server.status !== UNPAID) {
		throw new HttpError(
			409,
			HOST_REFUSED.code,
			"This server is not waiting for a payment, so it is not deleted."
		);
	}
	try {
		await hostCall<unknown>(target, "DELETE", "");
	} catch (error) {
		if (!isGone(error)) {
			throw error;
		}
	}
}

/* -------------------------------- messages -------------------------------- */

/** How old a signed message may be, and how far ahead Alchemy's clock. */
const SIGNATURE_WINDOW_SECONDS = 300;
const TIMESTAMP_RE = /^\d{1,12}$/;
const SHA256_HEX_RE = /^[0-9a-f]{64}$/i;

/** `t=<unix seconds>,v1=<hex>`, with more than one `v1` while a secret changes. */
function signatureParts(header: string): { at: string; sums: string[] } | null {
	let at = "";
	const sums: string[] = [];
	for (const part of header.split(",")) {
		const split = part.indexOf("=");
		if (split < 1) {
			return null;
		}
		const name = part.slice(0, split).trim();
		const value = part.slice(split + 1).trim();
		if (name === "t") {
			at = value;
		} else if (name === "v1" && SHA256_HEX_RE.test(value)) {
			sums.push(value);
		}
	}
	return TIMESTAMP_RE.test(at) && sums.length > 0 ? { at, sums } : null;
}

/**
 * Whether Alchemy signed exactly these bytes within the last five minutes
 * (`X-Alchemy-Signature`). `rawBody` is the body as it arrived, never JSON that
 * was parsed and written again. `now` is in milliseconds.
 */
export function verifyAlchemySignature(
	header: string | undefined,
	rawBody: string,
	now: number = Date.now()
): boolean {
	const env: Env = process.env;
	const secret = env.ALCHEMY_WEBHOOK_SECRET?.trim();
	const parts = header ? signatureParts(header) : null;
	if (!(secret && parts)) {
		return false;
	}
	const age = Math.abs(now / 1000 - Number(parts.at));
	if (age > SIGNATURE_WINDOW_SECONDS) {
		return false;
	}
	const wanted = createHmac("sha256", secret)
		.update(`${parts.at}.${rawBody}`)
		.digest();
	return parts.sums.some((sum) =>
		timingSafeEqual(Buffer.from(sum, "hex"), wanted)
	);
}
