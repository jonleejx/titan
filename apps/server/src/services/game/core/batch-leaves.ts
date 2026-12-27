// Who leaves the server in a batch. A player's events apply in the order the
// game sent them, so an item found just before leaving is given while the
// session is still open: only the `session.end` behind it tells that nobody is
// there any more to read about it (./found.ts).

/** By steamId: the seq of the player's last `session.end` in the batch. */
export type BatchLeaves = ReadonlyMap<string, number>;

/** The players whose session ends in a batch; its events are not validated yet. */
export function batchLeaves(
	events: readonly Record<string, unknown>[]
): BatchLeaves {
	const out = new Map<string, number>();
	for (const { seq, steamId, type } of events) {
		if (
			type === "session.end" &&
			typeof steamId === "string" &&
			typeof seq === "number"
		) {
			out.set(steamId, Math.max(seq, out.get(steamId) ?? 0));
		}
	}
	return out;
}
