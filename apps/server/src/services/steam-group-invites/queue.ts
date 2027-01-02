// A new player's invite to the Steam group (#164) starts here: queued by the
// first join, in its transaction. ./claim.ts gives it to the Steam bot.
import { type mongoose, SteamGroupInviteModel } from "@hype/db";

import { isFlagEnabled } from "../core/flags";

/** The invite comes a day after the first join, not in the middle of it. */
export const INVITE_DELAY_MS = 86_400_000;

/** Queues one invite per Steam account, ever. Off (the flag): nothing. */
export async function queueGroupInvite(
	player: { steamId: string; userId: mongoose.Types.ObjectId },
	joinedAt: Date,
	session: mongoose.ClientSession
): Promise<void> {
	if (!(await isFlagEnabled("steamGroupInvites"))) {
		return;
	}
	await SteamGroupInviteModel.updateOne(
		{ steamId: player.steamId },
		{
			$setOnInsert: {
				dueAt: new Date(joinedAt.getTime() + INVITE_DELAY_MS),
				joinedAt,
				userId: player.userId,
			},
		},
		{ session, upsert: true }
	);
}
