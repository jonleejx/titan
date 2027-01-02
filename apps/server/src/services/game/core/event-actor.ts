// The acting player of an event (ARCHITECTURE.md §5.4, §11.4): presence of
// the session it names and the player's profile, created on first sight.
import type { EventEnvelope } from "@hype/game-contract";

import type { BatchState } from "./batch-state";
import { ensureGamePlayer, findGameProfile } from "./players";
import { restorePlayingOn } from "./presence";
import { checkCorroboration, checkSupersede } from "./presence-admission";
import {
	checkPresence,
	findPresence,
	type PresenceRow,
} from "./presence-checks";
import type { GameProfile } from "./types";

/** The rows of the acting player, as they were read. */
interface ActorRows {
	presence: PresenceRow;
	profile: GameProfile | null;
}

/** What the checks know of the event by then. */
interface ActorEvent {
	occurredAt: Date;
	payload: unknown;
	/** When the server first saw it. */
	seenAt: Date;
}

/**
 * The session an event names and its player's profile, side by side (#1459).
 * Only reads: `resolveActor` judges them. Null for an event without a player,
 * and for `session.start`, which looks for them itself.
 */
export async function readActor(
	b: BatchState,
	{ sessionId, steamId, type }: EventEnvelope
): Promise<ActorRows | null> {
	if (!steamId || type === "session.start") {
		return null;
	}
	const [presence, profile] = await Promise.all([
		sessionId ? findPresence(b.install, sessionId) : null,
		findGameProfile(steamId),
	]);
	return { presence, profile };
}

/**
 * Presence and the acting player's profile (§5.4, §11.4), from what `readActor`
 * read. `session.start` runs the corroboration check and `ensureGamePlayer` as
 * pre-steps.
 */
export async function resolveActor(
	b: BatchState,
	env: EventEnvelope,
	actor: ActorRows | null,
	{ occurredAt, payload, seenAt }: ActorEvent
): Promise<GameProfile | null> {
	const { steamId } = env;
	if (!steamId) {
		return null;
	}
	if (env.type === "session.start") {
		await checkSupersede(b.server, steamId, occurredAt, b.receivedAt);
		await checkCorroboration(b.server, steamId, occurredAt, b.receivedAt, {
			batchPlayers: b.batchPlayers,
			firstSeenAt: seenAt,
		});
		const { name } = payload as { name?: unknown };
		const result = await ensureGamePlayer(
			b.server,
			steamId,
			typeof name === "string" ? name : "",
			b.receivedAt
		);
		return result.profile;
	}
	const reopened = await checkPresence(
		actor?.presence ?? null,
		steamId,
		env.sessionId,
		occurredAt,
		b.receivedAt
	);
	let existing = actor?.profile ?? null;
	if (reopened) {
		await restorePlayingOn(b.server, steamId, b.receivedAt);
		existing = await findGameProfile(steamId);
	}
	if (existing) {
		return existing;
	}
	const ensured = await ensureGamePlayer(b.server, steamId, "", b.receivedAt);
	return ensured.profile;
}
