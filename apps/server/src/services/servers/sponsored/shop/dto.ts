// A purchase as its owner sees it (titantf/titan#672). Contract:
// @hype/contracts/sponsored-server-shop.
import type { ServerPurchase } from "@hype/contracts/sponsored-server-shop";
import type { ServerPurchaseRow } from "@hype/db";

const iso = (date: Date | null): string | null => date?.toISOString() ?? null;

export const toPurchase = (row: ServerPurchaseRow): ServerPurchase => ({
	cancelAtPeriodEnd: row.cancelAtPeriodEnd,
	checkoutUrl: row.payment === "unpaid" ? row.checkoutUrl : null,
	createdAt: row.createdAt.toISOString(),
	endedAt: iso(row.endedAt),
	endReason: row.endReason,
	id: String(row._id),
	monthlyCents: row.monthlyCents,
	name: row.name,
	paidUntil: iso(row.paidUntil),
	payment: row.payment,
	place: row.placeName,
	serverId: row.gameServerId ? String(row.gameServerId) : null,
	setup: row.setup,
	setupMessage: row.setupMessage,
	size: row.sizeName,
});
