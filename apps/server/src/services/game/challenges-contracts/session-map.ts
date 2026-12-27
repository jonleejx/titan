// The map a player's challenge list is built for (titantf/titan#812): the map
// they joined on, "" when it is not known. A game session lasts over a map
// change and its map is never written again. The list and the counters must
// read the same one: with many tasks the map picks which ones the game holds.
//
// Where progress was earned is another question: `playedMap` below.
import { sameMap } from "@hype/contracts/server-rotation";
import { GamePresenceModel, type mongoose, ServerLiveModel } from "@hype/db";

import type { EventCtx } from "../core/registry";

async function presenceMap(
	where: {
		endedAt?: null;
		installId?: string;
		serverId?: mongoose.Types.ObjectId;
		sessionId?: string;
		steamId?: string;
	},
	session?: mongoose.ClientSession
): Promise<string> {
	const found = await GamePresenceModel.findOne(
		where,
		{ map: 1 },
		session ? { session } : {}
	)
		.sort({ startedAt: -1 })
		.lean<{ map?: string | null }>();
	return found?.map ?? "";
}

/** The map the player's open session on this server began on (snapshot). */
export const snapshotMap = (
	serverId: mongoose.Types.ObjectId,
	steamId: string
): Promise<string> => presenceMap({ endedAt: null, serverId, steamId });

/** The map the session of a counter event began on. */
export const counterMap = (ctx: EventCtx): Promise<string> =>
	ctx.sessionId
		? presenceMap(
				{ installId: ctx.install.installId, sessionId: ctx.sessionId },
				ctx.session
			)
		: Promise.resolve("");

/**
 * The map a server played at `at`, for a player who joined on `joined`. ""
 * when it changed since and the running map began later, or nobody knows when:
 * the server's tags say the mode then, never a map that may be long over.
 */
export async function mapAt(
	serverId: mongoose.Types.ObjectId,
	joined: string,
	at: Date
): Promise<string> {
	const live = await ServerLiveModel.findOne(
		{ serverId },
		{ map: 1, mapSince: 1 }
	).lean<{ map?: string; mapSince?: Date | null }>();
	if (!live?.map || joined === "" || sameMap(live.map, joined)) {
		return joined;
	}
	return live.mapSince && live.mapSince.getTime() <= at.getTime()
		? live.map
		: "";
}

/** The map a counter event was earned on. */
export const playedMap = async (ctx: EventCtx): Promise<string> =>
	mapAt(ctx.server._id, await counterMap(ctx), ctx.occurredAt);
