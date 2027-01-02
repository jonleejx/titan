// The map a player's challenge list is built for (titantf/titan#812): the map
// their server plays now, "" when it is not known. A game session lasts over a
// map change and its own map is never written again, so the map they joined on
// is only right until the next one (#727). The list and the counters must read
// the same one: with many tasks the map picks which ones the game holds.
//
// Where progress was earned is another question: `playedMap` below.
import { sameMap } from "@hype/contracts/server-rotation";
import { GamePresenceModel, type mongoose, ServerLiveModel } from "@hype/db";

import type { EventCtx } from "../core/registry";
import { sessionRowOf } from "../core/session-row";

interface Joined {
	map?: string | null;
	serverId: mongoose.Types.ObjectId;
	startedAt: Date;
}

/** The map a list is for, and since when if the player joined before it. */
export interface ListMap {
	changedAt: Date | null;
	map: string;
}

const NO_MAP: ListMap = { changedAt: null, map: "" };

const joinedOf = (where: {
	endedAt: null;
	serverId: mongoose.Types.ObjectId;
	steamId: string;
}) =>
	GamePresenceModel.findOne(where, { map: 1, serverId: 1, startedAt: 1 })
		.sort({ startedAt: -1 })
		.lean<Joined>();

/** The map a server plays now, and since when. */
interface Running {
	map?: string;
	mapSince?: Date | null;
}

const runningOn = async (
	serverId: mongoose.Types.ObjectId
): Promise<Running | null> =>
	await ServerLiveModel.findOne(
		{ serverId },
		{ map: 1, mapSince: 1 }
	).lean<Running>();

interface Kept {
	running: Running | null;
	serverId: string;
}

/** By the context of one run of the transaction, as in core/session-row.ts. */
const kept = new WeakMap<EventCtx, Kept>();

/**
 * `runningOn` for an event: each kind of task in a report asks for it, and one
 * transaction gets the same answer every time (#1459).
 */
async function runningFor(
	ctx: EventCtx,
	serverId: mongoose.Types.ObjectId
): Promise<Running | null> {
	const before = kept.get(ctx);
	if (before?.serverId === String(serverId)) {
		return before.running;
	}
	const running = await runningOn(serverId);
	kept.set(ctx, { running, serverId: String(serverId) });
	return running;
}

/**
 * The map the server plays now for who joined with `joined`: its own when that
 * one began after they joined. Before the server told of a new map, whoever
 * joined on it knows better.
 */
async function mapNow(
	joined: Joined | null,
	running = runningOn
): Promise<ListMap> {
	if (!joined) {
		return NO_MAP;
	}
	const live = await running(joined.serverId);
	if (live?.map && live.mapSince && live.mapSince > joined.startedAt) {
		return { changedAt: live.mapSince, map: live.map };
	}
	return { changedAt: null, map: joined.map ?? "" };
}

/** The map of the player's list on this server (snapshot). */
export const snapshotMap = async (
	serverId: mongoose.Types.ObjectId,
	steamId: string
): Promise<string> =>
	(await mapNow(await joinedOf({ endedAt: null, serverId, steamId }))).map;

/** The map of the list a counter event is read with. */
export const counterMap = async (ctx: EventCtx): Promise<ListMap> =>
	mapNow(await sessionRowOf(ctx), (serverId) => runningFor(ctx, serverId));

/**
 * The map a server played at `at`, for a player who joined on `joined`. ""
 * when it changed since and the running map began later, or nobody knows when:
 * the server's tags say the mode then, never a map that may be long over.
 */
export async function mapAt(
	serverId: mongoose.Types.ObjectId,
	joined: string,
	at: Date,
	running = runningOn
): Promise<string> {
	const live = await running(serverId);
	if (!live?.map || joined === "" || sameMap(live.map, joined)) {
		return joined;
	}
	return live.mapSince && live.mapSince.getTime() <= at.getTime()
		? live.map
		: "";
}

/** The map a counter event was earned on. */
export const playedMap = async (ctx: EventCtx): Promise<string> =>
	mapAt(
		ctx.server._id,
		(await sessionRowOf(ctx))?.map ?? "",
		ctx.occurredAt,
		(serverId) => runningFor(ctx, serverId)
	);
