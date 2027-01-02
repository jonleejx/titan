// One bought server in the API description, for its owner (./sponsored-shop)
// and for staff (./admin/sponsored-purchases): `ServerPurchase` of
// @hype/contracts/sponsored-server-shop.
import {
	PURCHASE_END_REASONS,
	PURCHASE_PAYMENTS,
	PURCHASE_SETUP_STATES,
} from "@hype/contracts/sponsored-server-shop";
import { z } from "zod";

export const purchaseResponse = z.object({
	cancelAtPeriodEnd: z.boolean(),
	checkoutUrl: z.string().nullable(),
	createdAt: z.string(),
	endedAt: z.string().nullable(),
	endReason: z.enum(PURCHASE_END_REASONS).nullable(),
	id: z.string(),
	monthlyCents: z.number().int(),
	name: z.string(),
	paidUntil: z.string().nullable(),
	payment: z.enum(PURCHASE_PAYMENTS),
	place: z.string(),
	serverId: z.string().nullable(),
	setup: z.enum(PURCHASE_SETUP_STATES),
	setupMessage: z.string(),
	size: z.string(),
});
