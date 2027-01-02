// The due Steam group invites, given to the Steam bot (#164).
//
// An invite is given out once: a bot that stops between fetching and sending
// loses it, which is better than asking a player twice. Who should not get one
// is read now, not when it was queued: players who switched it off, left the
// website, are banned, or are in the group already.
import {
	type mongoose,
	ProfileModel,
	SteamGroupInviteModel,
	UserModel,
} from "@hype/db";

import { banLockoutOf } from "../../lib/ban-gate";
import { steamGroupState } from "../commerce/steam-group";
import { isFlagEnabledFresh } from "../core/flags";

/** The group's 64-bit id: 103582791429521408 + STEAM_GROUP_GID. */
export const STEAM_GROUP_ID64 = "103582791440291260";
/** Invites one fetch gives out at most. */
export const INVITE_BATCH = 5;
/** Invites in any 24 hours at most: Steam limits accounts that send many. */
export const INVITE_DAILY_LIMIT = 50;
const DAY_MS = 86_400_000;
/** After this long the first visit is old news: no invite any more. */
export const INVITE_LATE_MS = 14 * DAY_MS;
/** Steam gave no answer about the player's groups: ask again after this. */
export const INVITE_RETRY_MS = 60 * 60_000;

export interface GroupInvite {
	id: string;
	steamId: string;
}

interface Row {
	_id: mongoose.Types.ObjectId;
	joinedAt: Date;
	steamId: string;
	userId: mongoose.Types.ObjectId;
}

async function verdict(row: Row, now: Date): Promise<"go" | "later" | "skip"> {
	if (now.getTime() - row.joinedAt.getTime() > INVITE_LATE_MS) {
		return "skip";
	}
	const [profile, user] = await Promise.all([
		ProfileModel.findOne(
			{ userId: row.userId },
			{ "settings.steamGroupInvites": 1 }
		).lean<{ settings?: { steamGroupInvites?: boolean } | null }>(),
		UserModel.findById(row.userId, { role: 1 }).lean<{
			role?: string | null;
		}>(),
	]);
	if (!profile || profile.settings?.steamGroupInvites === false) {
		return "skip";
	}
	const ban = await banLockoutOf(
		{ id: String(row.userId), role: user?.role, steamId: row.steamId },
		now
	);
	if (ban) {
		return "skip";
	}
	const state = await steamGroupState(row.steamId);
	if (state === "unavailable") {
		return "later";
	}
	// "private": Steam hides the groups, so a member may be asked; Steam itself
	// refuses an invite to a group the player is in.
	return state === "member" ? "skip" : "go";
}

/** The invites to send now, oldest first. None while the flag is off. */
export async function claimGroupInvites(
	now = new Date()
): Promise<GroupInvite[]> {
	if (!(await isFlagEnabledFresh("steamGroupInvites"))) {
		return [];
	}
	const today = await SteamGroupInviteModel.countDocuments({
		claimedAt: { $gt: new Date(now.getTime() - DAY_MS) },
	});
	const room = Math.min(INVITE_BATCH, INVITE_DAILY_LIMIT - today);
	if (room <= 0) {
		return [];
	}
	const due = await SteamGroupInviteModel.find({
		dueAt: { $lte: now },
		state: "pending",
	})
		.sort({ dueAt: 1 })
		.limit(room)
		.lean<Row[]>();
	const invites: GroupInvite[] = [];
	for (const row of due) {
		// biome-ignore lint/performance/noAwaitInLoops: a few rows, one question to Steam at a time
		const answer = await verdict(row, now);
		const waiting = { _id: row._id, state: "pending" as const };
		if (answer === "go") {
			// Two fetches at once: only one of them gets the row.
			const { modifiedCount } = await SteamGroupInviteModel.updateOne(waiting, {
				$set: { claimedAt: now, state: "claimed" },
			});
			if (modifiedCount === 1) {
				invites.push({ id: String(row._id), steamId: row.steamId });
			}
		} else {
			await SteamGroupInviteModel.updateOne(waiting, {
				$set:
					answer === "skip"
						? { state: "skipped" }
						: { dueAt: new Date(now.getTime() + INVITE_RETRY_MS) },
			});
		}
	}
	return invites;
}

/** The bot's report on an invite it fetched; false when it has no such one. */
export async function finishGroupInvite(
	id: string,
	sent: boolean
): Promise<boolean> {
	const { modifiedCount } = await SteamGroupInviteModel.updateOne(
		{ _id: id, state: "claimed" },
		{ $set: { state: sent ? "sent" : "failed" } }
	);
	return modifiedCount === 1;
}
