// The modes the daily raid is picked from: those a server runs, so nobody gets
// a raid they cannot play (#1300).
import { DAILY_RAID_GAMEMODES } from "@hype/db";

import { raidMatches } from "../game/economy/boosts";
import { isLive, pollerActive } from "../servers/live-state/state";
import { loadLive } from "../servers/live-state/store";

/** A server that was up this recently most likely still runs its mode. */
const SEEN_MS = 24 * 3_600_000;

/**
 * Raid modes a server that is up runs (its hostname names the mode, as the
 * raid boost matches it). When no server was looked at lately, as in the first
 * seconds after the API was away, the servers seen within the last day count
 * too (#6979). All modes when there is none of those either, so the pool is
 * never empty.
 */
export async function liveRaidPool(now: Date): Promise<readonly string[]> {
	const servers = [...(await loadLive()).values()];
	const looked = servers.some((server) => pollerActive(server, now));
	const since = now.getTime() - SEEN_MS;
	const hosts = servers
		.filter((server) => {
			const seen = server.lastSeenAt ?? server.plugin.at;
			return (
				isLive(server, now) ||
				(!looked && seen && new Date(seen).getTime() > since)
			);
		})
		.map((server) => server.hostname);
	const modes = DAILY_RAID_GAMEMODES.filter((mode) =>
		hosts.some((host) => raidMatches(mode, host))
	);
	return modes.length > 0 ? modes : DAILY_RAID_GAMEMODES;
}
