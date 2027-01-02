// Buying a sponsored server (titantf/titan#672): what is for sale, the
// checkout, and what somebody bought. The payment is taken by Alchemy; nothing
// a browser sends here says that something was paid. While selling is off,
// `/shop` answers `open: false` and buying is refused, and everything bought
// before keeps working.
//   GET  /api/servers/sponsored/shop
//   GET  /api/servers/sponsored/purchases
//   POST /api/servers/sponsored/purchases
//   GET  /api/servers/sponsored/purchases/:id
//   POST /api/servers/sponsored/purchases/:id/checkout
//   POST /api/servers/sponsored/purchases/:id/renewal
//   GET  /api/servers/sponsored/:id/purchase
// Contract: @hype/contracts/sponsored-server-shop.
import {
	SHOP_SERVER_NAME_MAX,
	SHOP_SERVER_NAME_MIN,
} from "@hype/contracts/sponsored-server-shop";
import { Hono } from "hono";
import { z } from "zod";

import { adultGate } from "../../lib/age-gate";
import {
	type AppEnv,
	currentUser,
	objectId,
	rateLimit,
	requireUser,
	validate,
} from "../../lib/http";
import { idempotent } from "../../lib/idempotency";
import { describe } from "../../lib/route-meta";
import {
	HOST_REFUSED,
	HOST_UNREACHABLE,
} from "../../services/servers/hosts/client";
import { sponsoredAccess } from "../../services/servers/sponsored/access";
import {
	PAYMENT_PROCESSING,
	SHOP_BUSY,
	SHOP_CLOSED,
	SHOP_PAUSED,
	SHOP_SOLD_OUT,
} from "../../services/servers/sponsored/shop/alchemy";
import {
	buyServer,
	myPurchases,
	NOT_RENEWABLE,
	PRICE_CHANGED,
	payPurchase,
	purchaseOf,
	purchaseOfServer,
	SHOP_LIMIT,
	serverShop,
	setRenewal,
} from "../../services/servers/sponsored/shop/purchases";
import { TEMPLATE_NOT_OFFERED } from "../../services/servers/templates/sponsor";
import { requestKey } from "../commerce/common";
import { idParam, text } from "./admin/shared";
import { callerOf } from "./sponsored-caller";
import { purchaseResponse } from "./sponsored-purchase-response";

const MINUTE_MS = 60_000;
const EMAIL_MAX = 200;
/** Above any price there is: a typo in a script, not a purchase. */
const MONTHLY_CENTS_MAX = 1_000_000;
/**
 * Longer than the whole talk with Alchemy, a second look for the server
 * included: a press with the same key never starts a second checkout.
 */
const BUY_LEASE_MS = 3 * MINUTE_MS;

/** Alchemy's plan and location ids. */
const shopId = z
	.string()
	.min(1)
	.max(40)
	.regex(/^[\w.-]+$/, "Unknown choice");

const shopResponse = z.object({
	open: z.boolean(),
	places: z.array(
		z.object({ city: z.string(), country: z.string(), id: z.string() })
	),
	prices: z.array(
		z.object({
			monthlyCents: z.number().int(),
			placeId: z.string(),
			sizeId: z.string(),
		})
	),
	sizes: z.array(
		z.object({
			id: z.string(),
			memoryMb: z.number(),
			name: z.string(),
			vcpu: z.number(),
		})
	),
	templates: z.array(
		z.object({
			description: z.string(),
			id: z.string(),
			mapPool: z.string().nullable(),
			name: z.string(),
		})
	),
});

const buyInput = z.object({
	email: z.email("Enter an e-mail address").max(EMAIL_MAX),
	monthlyCents: z.number().int().min(1).max(MONTHLY_CENTS_MAX),
	name: text(SHOP_SERVER_NAME_MAX).pipe(
		z.string().trim().min(SHOP_SERVER_NAME_MIN, "Give it a name")
	),
	placeId: shopId,
	sizeId: shopId,
	templateId: objectId,
});

export const sponsoredShopRoutes = new Hono<AppEnv>()
	.get(
		"/shop",
		describe({
			description:
				"Sizes, places, monthly prices and templates of the servers a sponsor can buy. `open: false` with empty lists while nothing is for sale.",
			response: shopResponse,
			summary: "What a sponsored server costs, and where it can run",
		}),
		rateLimit({
			by: "ip",
			key: "servers.sponsored-shop",
			max: 60,
			store: "memory",
			windowMs: MINUTE_MS,
		}),
		async (c) => c.json(await serverShop())
	)
	.get(
		"/purchases",
		describe({
			response: z.object({ items: z.array(purchaseResponse) }),
			summary: "The servers I bought, newest first",
		}),
		requireUser,
		async (c) => c.json(await myPurchases(currentUser(c).id))
	)
	.post(
		"/purchases",
		describe({
			description:
				"18 and over. Opens a checkout for one server that renews each month. `checkoutUrl` of the answer is where to pay. `monthlyCents` is the price the page showed: another price now is refused.",
			errors: [
				SHOP_CLOSED,
				SHOP_SOLD_OUT,
				SHOP_PAUSED,
				SHOP_BUSY,
				SHOP_LIMIT,
				PRICE_CHANGED,
				TEMPLATE_NOT_OFFERED,
			],
			response: purchaseResponse,
			status: 201,
			summary: "Buy a sponsored server",
		}),
		requireUser,
		adultGate,
		rateLimit({
			key: "servers.sponsored-buy",
			max: 10,
			windowMs: 10 * MINUTE_MS,
		}),
		idempotent({ leaseMs: BUY_LEASE_MS }),
		validate("json", buyInput),
		async (c) => {
			const { id, steamId } = callerOf(c);
			return c.json(
				await buyServer({ id, steamId }, c.req.valid("json"), requestKey(c)),
				201
			);
		}
	)
	.get(
		"/purchases/:id",
		describe({
			response: purchaseResponse,
			summary: "One server I bought: its payment and its setup",
		}),
		requireUser,
		// The page asks every few seconds while something is still going to change.
		rateLimit({
			key: "servers.sponsored-purchase",
			max: 60,
			windowMs: MINUTE_MS,
		}),
		validate("param", idParam),
		async (c) =>
			c.json(await purchaseOf(currentUser(c).id, c.req.valid("param").id))
	)
	.post(
		"/purchases/:id/checkout",
		describe({
			description:
				"18 and over. `checkoutUrl` of the answer is where to pay now: the open checkout, or a new one when that expired. Null when nothing is left to pay.",
			errors: [
				PAYMENT_PROCESSING,
				SHOP_CLOSED,
				SHOP_SOLD_OUT,
				SHOP_PAUSED,
				SHOP_BUSY,
				PRICE_CHANGED,
			],
			response: purchaseResponse,
			summary: "Pay for a server I ordered before",
		}),
		requireUser,
		adultGate,
		rateLimit({
			key: "servers.sponsored-pay",
			max: 10,
			windowMs: 10 * MINUTE_MS,
		}),
		idempotent({ leaseMs: BUY_LEASE_MS }),
		validate("param", idParam),
		async (c) =>
			c.json(await payPurchase(currentUser(c).id, c.req.valid("param").id))
	)
	.post(
		"/purchases/:id/renewal",
		describe({
			description:
				"`renews: false` ends the plan: the server runs until the paid time is over. `renews: true` takes that back while the time still runs.",
			errors: [NOT_RENEWABLE, HOST_UNREACHABLE, HOST_REFUSED],
			response: purchaseResponse,
			summary: "Stop or resume the monthly renewal of my server",
		}),
		requireUser,
		rateLimit({
			key: "servers.sponsored-renewal",
			max: 10,
			windowMs: 10 * MINUTE_MS,
		}),
		idempotent(),
		validate("param", idParam),
		validate("json", z.object({ renews: z.boolean() })),
		async (c) =>
			c.json(
				await setRenewal(
					currentUser(c).id,
					c.req.valid("param").id,
					c.req.valid("json").renews
				)
			)
	)
	.get(
		"/:id/purchase",
		describe({
			description:
				"Null for a server that was not bought here, and for everybody who did not buy it, co-admins included.",
			response: z.object({ purchase: purchaseResponse.nullable() }),
			summary: "What my sponsored server costs and until when it is paid",
		}),
		requireUser,
		validate("param", idParam),
		async (c) => {
			const { id } = c.req.valid("param");
			await sponsoredAccess(callerOf(c), id);
			return c.json({
				purchase: await purchaseOfServer(currentUser(c).id, id),
			});
		}
	);
