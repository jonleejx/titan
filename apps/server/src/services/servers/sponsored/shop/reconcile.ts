// Keeps purchases in line with Alchemy (titantf/titan#672). A notice from
// Alchemy, the player's page and the job all end in `syncPurchase`: it reads
// the server at Alchemy again and stores what that means (./payment.ts), then
// brings the registry and the sponsor row along (./registry.ts).
//
// Two runs at once: each takes a ticket (`checkedAt`) before it asks Alchemy
// and stores its answer only while that ticket is the last one. So an older
// answer never replaces a newer one ("unpaid" after "paid").
import { ServerPurchaseModel, type ServerPurchaseRow } from "@hype/db";
import { isObjectIdString } from "@hype/db/lib/text";
import { log } from "evlog";

import type { JobContext } from "../../../../jobs/types";
import { errorMessage, isDomainError, notFound } from "../../../../lib/errors";
import { HOST_REFUSED, HOST_UNREACHABLE } from "../../hosts/client";
import { shopPanel } from "../../hosts/targets";
import {
	deleteUnpaid,
	findShopServer,
	readShopServer,
	type ShopServer,
} from "./alchemy";
import { ended, isGivenUp, isLive, purchaseChange } from "./payment";
import { keepServer } from "./registry";

const TICKET_TRIES = 5;
/** Purchases one run of the job looks at; the rest waits for the next minute. */
const BATCH = 50;
/** A little under the minute between two runs, so each run finds its rows. */
const MOVING_EVERY_MS = 50_000;
/** A running server gets another address when it wakes up. */
const SETTLED_EVERY_MS = 10 * 60_000;
/** An ended one is still looked at for a payment that came too late. */
const ENDED_FOR_MS = 2 * 86_400_000;

const purchaseById = (id: string) =>
	ServerPurchaseModel.findById(id).lean<ServerPurchaseRow>();

/**
 * Take the next ticket of a purchase, later than every one before it. What an
 * older run read is not stored after this. Null for no such purchase.
 */
export async function takeTicket(
	id: string
): Promise<ServerPurchaseRow | null> {
	for (let tries = 0; tries < TICKET_TRIES; tries += 1) {
		// biome-ignore lint/performance/noAwaitInLoops: each try needs the ticket before it
		const row = await purchaseById(id);
		if (!row) {
			return null;
		}
		const last = row.checkedAt?.getTime() ?? 0;
		const taken = await ServerPurchaseModel.findOneAndUpdate(
			{ _id: row._id, checkedAt: row.checkedAt },
			{ $set: { checkedAt: new Date(Math.max(Date.now(), last + 1)) } },
			{ returnDocument: "after" }
		).lean<ServerPurchaseRow>();
		if (taken) {
			return taken;
		}
	}
	throw new Error("server purchase: too many runs at once");
}

/** The server of this purchase at Alchemy; null when Alchemy has none. */
async function readServer(row: ServerPurchaseRow): Promise<ShopServer | null> {
	const ref = String(row._id);
	const server = row.alchemyId
		? await readShopServer(row.alchemyId)
		: await findShopServer(ref);
	if (server?.externalRef && server.externalRef !== ref) {
		throw new Error("server purchase: Alchemy's server is of another purchase");
	}
	return server;
}

/**
 * Delete a server nobody paid for within a day. True when it is gone; false
 * when Alchemy says it is not waiting for a payment any more.
 */
async function dropUnpaid(server: ShopServer): Promise<boolean> {
	try {
		await deleteUnpaid(server.id);
		return true;
	} catch (error) {
		if (isDomainError(error) && error.code === HOST_REFUSED.code) {
			return false;
		}
		throw error;
	}
}

/** What Alchemy says, as the change to store and the server it is about. */
async function look(row: ServerPurchaseRow) {
	const first = await readServer(row);
	const now = new Date();
	if (!isGivenUp(row, first, now)) {
		return { change: purchaseChange(row, first, now), now, server: first };
	}
	if (await dropUnpaid(first)) {
		const change = { alchemyId: first.id, ...ended(row, now) };
		return { change, now, server: null };
	}
	// Paid in the last second: read what it is now.
	const server = await readServer({ ...row, alchemyId: first.id });
	return { change: purchaseChange(row, server, now), now, server };
}

function warnNotFound(row: ServerPurchaseRow): void {
	log.warn({
		action: "servers.shop.missing",
		message: "Alchemy does not know a paid server: deleted, or a wrong key",
		purchase: String(row._id),
		server: row.alchemyId,
	});
}

/**
 * Read one purchase at Alchemy again and store what it is now. Null for no
 * such purchase; throws when Alchemy did not answer, and then nothing changed.
 */
export async function syncPurchase(
	id: string
): Promise<ServerPurchaseRow | null> {
	const row = await takeTicket(id);
	if (!row) {
		return null;
	}
	const { change, now, server } = await look(row);
	if (!server && isLive(row, now)) {
		warnNotFound(row);
	}
	const mine = { _id: row._id, checkedAt: row.checkedAt };
	const stored =
		Object.keys(change).length === 0
			? await ServerPurchaseModel.findOne(mine).lean<ServerPurchaseRow>()
			: await ServerPurchaseModel.findOneAndUpdate(
					mine,
					{ $set: change },
					{ returnDocument: "after" }
				).lean<ServerPurchaseRow>();
	if (stored) {
		await keepServer(stored, server, now);
	}
	// Without `stored` a later run has a newer answer and does the rest.
	return await purchaseById(id);
}

/**
 * Alchemy said that something changed on a server. Only which server is used:
 * what changed is read again. Throws when it cannot be read, so that Alchemy
 * sends the notice again.
 */
export async function syncFromWebhook({
	externalRef,
	serverId,
}: {
	externalRef: string | null;
	serverId: string;
}): Promise<"done" | "unknown"> {
	const row = await ServerPurchaseModel.findOne(
		isObjectIdString(externalRef)
			? { _id: externalRef }
			: { alchemyId: serverId }
	)
		.select("_id")
		.lean<Pick<ServerPurchaseRow, "_id">>();
	if (!row) {
		return "unknown";
	}
	if (!(await syncPurchase(String(row._id)))) {
		throw notFound("This purchase is gone");
	}
	return "done";
}

/* ----------------------------------- job ---------------------------------- */

/** Ids of the purchases to look at now, the longest unread first. */
async function dueIds(now: number): Promise<string[]> {
	const moving = { $lt: new Date(now - MOVING_EVERY_MS) };
	const settled = { $lt: new Date(now - SETTLED_EVERY_MS) };
	const rows = await ServerPurchaseModel.find({
		$or: [
			{ checkedAt: null, payment: { $ne: "ended" } },
			{ checkedAt: moving, payment: { $in: ["opening", "unpaid"] } },
			{
				checkedAt: moving,
				payment: "paid",
				setup: { $nin: ["failed", "ready"] },
			},
			{ checkedAt: settled, payment: { $in: ["overdue", "paid"] } },
			{
				checkedAt: settled,
				endedAt: { $gt: new Date(now - ENDED_FOR_MS) },
				payment: "ended",
			},
		],
	})
		.sort({ checkedAt: 1 })
		.limit(BATCH)
		.select("_id")
		.lean<Pick<ServerPurchaseRow, "_id">[]>();
	return rows.map((row) => String(row._id));
}

const isDown = (error: unknown) =>
	isDomainError(error) && error.code === HOST_UNREACHABLE.code;

/** One run of the job; asks only the database when there is nothing to do. */
export async function runPurchaseSync(
	ctx: Pick<JobContext, "log" | "signal">
): Promise<{ failed: number; synced: number }> {
	const count = { failed: 0, synced: 0 };
	// Without the key nothing can be read, and nothing may end because of that.
	if (!shopPanel(process.env)) {
		return count;
	}
	for (const id of await dueIds(Date.now())) {
		if (ctx.signal.aborted) {
			break;
		}
		try {
			// biome-ignore lint/performance/noAwaitInLoops: one server at a time is gentle on Alchemy
			await syncPurchase(id);
			count.synced += 1;
		} catch (error) {
			count.failed += 1;
			ctx.log("a bought server was not read", {
				error: errorMessage(error),
				purchase: id,
			});
			if (isDown(error)) {
				break;
			}
		}
	}
	return count;
}
