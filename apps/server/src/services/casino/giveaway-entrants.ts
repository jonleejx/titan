// Who is still in the draw of a giveaway (./giveaway.ts).
import { GiveawayEntryModel, ProfileModel } from "@hype/db";

import { transferBlocked } from "../market/transfer-guard";
import type { ObjectId, Session } from "./types";

/**
 * Entries of players who were banned, got a trade ban or deleted their account
 * after they entered leave the draw, so none of them wins: nothing reaches a
 * banned account, and nobody can open one that is gone. A host banned since
 * still gives the prize: the players entered for it in good faith.
 */
export async function dropEntrantsWhoCannotWin(
	giveawayId: ObjectId,
	now: Date,
	session: Session
): Promise<void> {
	const entries = await GiveawayEntryModel.find(
		{ giveawayId },
		{ steamId: 1, userId: 1 },
		{ session }
	).lean<{ _id: ObjectId; steamId?: string | null; userId: ObjectId }[]>();
	if (entries.length === 0) {
		return;
	}
	const blocked = await transferBlocked(entries, now, session);
	const profiles = await ProfileModel.find(
		{ userId: { $in: entries.map((entry) => entry.userId) } },
		{ userId: 1 },
		{ session }
	).lean<{ userId: ObjectId }[]>();
	const here = new Set(profiles.map((profile) => String(profile.userId)));
	const out = entries.filter(
		(entry, i) => blocked[i] || !here.has(String(entry.userId))
	);
	if (out.length > 0) {
		await GiveawayEntryModel.deleteMany(
			{ _id: { $in: out.map((entry) => entry._id) } },
			{ session }
		);
	}
}
