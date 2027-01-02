// The sponsored servers players bought (titantf/titan#672), for staff: who
// bought which one, how far the payment and the setup are, and why nothing can
// be bought now. Admins only, and not staff whose grant is for some servers.
// Nothing here takes, moves or gives back money: that is Alchemy's checkout.
//   GET  /api/servers/admin/sponsored-purchases?filter=&page=
//   POST /api/servers/admin/sponsored-purchases/:id/retry
import { STAFF_PURCHASE_FILTERS } from "@hype/contracts/sponsored-server-shop";
import { pageQuerySchema } from "@hype/db/lib/pagination";
import { Hono } from "hono";
import { createMiddleware } from "hono/factory";
import { z } from "zod";

import {
	type AppEnv,
	rateLimit,
	requireRole,
	validate,
} from "../../../lib/http";
import { idempotent } from "../../../lib/idempotency";
import { describe } from "../../../lib/route-meta";
import { staffActorOf } from "../../../lib/staff-audit";
import { assertEveryServerScope } from "../../../services/admin/server-scope";
import {
	listPurchases,
	NOT_RETRYABLE,
	retrySetup,
} from "../../../services/servers/sponsored/shop/staff";
import { purchaseResponse } from "../sponsored-purchase-response";
import { logAs } from "./hosts";
import { idParam } from "./shared";
import { okResponse } from "./staff-content";

const forAllServers = createMiddleware<AppEnv>(async (c, next) => {
	await assertEveryServerScope(staffActorOf(c));
	await next();
});

const listResponse = z.object({
	items: z.array(
		purchaseResponse.extend({
			alchemyId: z.string().nullable(),
			ownerAvatar: z.string(),
			ownerId: z.string(),
			ownerName: z.string(),
			ownerSteamId: z.string(),
		})
	),
	page: z.number().int(),
	pageSize: z.number().int(),
	problem: z.string().nullable(),
	total: z.number().int(),
});

export const sponsoredPurchaseRoutes = new Hono<AppEnv>()
	.get(
		"/sponsored-purchases",
		describe({
			response: listResponse,
			summary: "The servers sponsors bought, and why selling is closed",
		}),
		requireRole("admin"),
		forAllServers,
		validate(
			"query",
			pageQuerySchema.pick({ page: true }).extend({
				filter: z.enum(STAFF_PURCHASE_FILTERS).default("current"),
			})
		),
		async (c) => {
			const { filter, page } = c.req.valid("query");
			return c.json(await listPurchases(filter, page));
		}
	)
	.post(
		"/sponsored-purchases/:id/retry",
		describe({
			errors: [NOT_RETRYABLE],
			response: okResponse,
			summary: "Start the stopped setup of a bought server again",
		}),
		requireRole("admin"),
		forAllServers,
		rateLimit({
			key: "servers.sponsored-retry",
			max: 20,
			windowMs: 10 * 60_000,
		}),
		idempotent(),
		validate("param", idParam),
		async (c) => {
			await retrySetup(c.req.valid("param").id, logAs(c));
			return c.json({ ok: true as const });
		}
	);
