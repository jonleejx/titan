// The servers players bought, as staff see them, and a stopped setup started
// again (titantf/titan#672). Routes: routes/servers/admin/sponsored-purchases.ts.
// Nothing here touches a payment: that is Alchemy's checkout.
import type {
	StaffPurchaseFilter,
	StaffServerPurchase,
	StaffServerPurchases,
} from "@hype/contracts/sponsored-server-shop";
import { ServerPurchaseModel, type ServerPurchaseRow } from "@hype/db";

import { HttpError, notFound } from "../../../../lib/errors";
import { loadProfileCards } from "../../../core/user-cards";
import type { LogHost } from "../../hosts";
import { shopProblem } from "./alchemy";
import { toPurchase } from "./dto";
import { SERVER_NOT_FOUND, setupStart } from "./payment";
import { ADDRESS_TAKEN } from "./registry";

export const NOT_RETRYABLE = {
	code: "NOT_RETRYABLE",
	description:
		"Only a setup that stopped can be started again, on a server that is paid.",
	status: 409,
} as const;

const PAGE_SIZE = 25;

/** What a filter of the staff page looks for in the database. */
const FILTERS = {
	current: { payment: { $ne: "ended" } },
	ended: { payment: "ended" },
	/** Somebody has to look: the player waits for staff, or did not pay. */
	problem: {
		$or: [
			{ setup: "failed" },
			{ payment: "overdue" },
			{ setupMessage: { $in: [ADDRESS_TAKEN, SERVER_NOT_FOUND] } },
		],
		payment: { $ne: "ended" },
	},
} as const satisfies Record<StaffPurchaseFilter, object>;

/** One page of purchases, newest first, and why nothing can be bought now. */
export async function listPurchases(
	filter: StaffPurchaseFilter,
	page: number
): Promise<StaffServerPurchases> {
	const query: Record<string, unknown> = FILTERS[filter];
	const [rows, total] = await Promise.all([
		ServerPurchaseModel.find(query)
			.sort({ createdAt: -1, _id: -1 })
			.skip((page - 1) * PAGE_SIZE)
			.limit(PAGE_SIZE)
			.lean<ServerPurchaseRow[]>(),
		ServerPurchaseModel.countDocuments(query),
	]);
	const cards = await loadProfileCards(rows.map((row) => row.userId));
	const items = rows.map((row): StaffServerPurchase => {
		const card = cards.get(String(row.userId));
		return {
			...toPurchase(row),
			alchemyId: row.alchemyId,
			ownerAvatar: card?.avatar ?? "",
			ownerId: String(row.userId),
			ownerName: card?.name ?? "",
			ownerSteamId: row.steamId || card?.steamId || "",
		};
	});
	return { items, page, pageSize: PAGE_SIZE, problem: shopProblem(), total };
}

/**
 * Start a stopped setup again from its first step; the job (./setup.ts) does
 * it. Two presses at once start it once.
 */
export async function retrySetup(id: string, log: LogHost): Promise<void> {
	const row = await ServerPurchaseModel.findOneAndUpdate(
		{ _id: id, payment: "paid", setup: "failed" },
		{ $set: setupStart(new Date()) },
		{ returnDocument: "after" }
	).lean<ServerPurchaseRow>();
	if (row) {
		await log(`started the setup of the bought server ${row.name} again`);
		return;
	}
	if (!(await ServerPurchaseModel.exists({ _id: id }))) {
		throw notFound("Purchase not found");
	}
	throw new HttpError(
		NOT_RETRYABLE.status,
		NOT_RETRYABLE.code,
		NOT_RETRYABLE.description
	);
}
