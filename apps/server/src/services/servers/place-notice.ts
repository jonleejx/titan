// A place on a server is kept for a player: the website, the bell and push
// (#1532). Their page shows it by itself, but it may be in a tab nobody looks
// at, and the place lapses after a few minutes. Used by the server queue
// (#510) and by "Challenge now" (#1894), with the party invites' switch, on by
// default (push/prefs.ts). Who plays on a server of ours is told
// in the game instead (./party/ready-notice.ts).
import { PLACE_NOTICE } from "@hype/contracts/server-queue-limits";
import type { mongoose } from "@hype/db";

import { logEvent } from "../../lib/request-log";
import { notify } from "../core/notifications";
import { markSeenElsewhere } from "../core/notifications-read";

type ObjectId = mongoose.Types.ObjectId;

interface Place {
	matchId: string;
	/** Who leads the party there; without it the player goes on their own. */
	partyLeaderId?: ObjectId | undefined;
	recipientId: ObjectId;
	server: { id: string; name: string };
	/** What they wait for, such as a map or a mission. */
	title: string;
	until: Date;
}

export async function tellPlace(
	{ matchId, partyLeaderId, recipientId, server, title, until }: Place,
	now: Date
): Promise<void> {
	const minutes = Math.max(
		1,
		Math.round((until.getTime() - now.getTime()) / 60_000)
	);
	const next = partyLeaderId
		? "Join your party there."
		: `Your place is kept for ${minutes} ${minutes === 1 ? "minute" : "minutes"}.`;
	await notify({
		category: "activity",
		href: `/servers/${server.id}`,
		message: `${title} is on at ${server.name}. ${next}`,
		payload: { matchId },
		recipientId,
		...(partyLeaderId ? { senderId: partyLeaderId } : {}),
		title: partyLeaderId
			? "Your party's server is ready"
			: "Your server is ready",
		type: PLACE_NOTICE,
	});
}

/**
 * The place was used, given back or lost: its notice goes away everywhere. One
 * that stays is no reason to stop.
 */
export async function placeOver(
	matchId: string | null | undefined,
	userIds: readonly ObjectId[]
): Promise<void> {
	if (!matchId) {
		return;
	}
	await Promise.all(
		userIds.map((userId) =>
			markSeenElsewhere(userId, {
				"payload.matchId": matchId,
				type: PLACE_NOTICE,
			})
		)
	).catch((error: unknown) =>
		logEvent("warn", { action: "servers.place_notice.clear_failed" }, error)
	);
}
