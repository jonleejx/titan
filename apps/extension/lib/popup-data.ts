import type { ClientVersionsResponse } from "@hype/contracts/client";
import { isClientOutdated } from "@hype/contracts/client";
import type { ViewerBrief } from "@hype/contracts/core";

import { type ApiClient, ApiError } from "./request";
import type { PlayerCount, ServerList, ServerView } from "./types";

export const MAX_SERVERS = 8;

export interface PopupData {
	count: PlayerCount | null;
	/** Set when nothing about the servers or the account answered (site unreachable). */
	error: string | null;
	me: ViewerBrief | null;
	/** `/api/core/viewer/brief` failed (signed out is `me: null`, not an error). */
	meError: string | null;
	servers: ServerView[];
	/** `/api/servers` failed: an empty list then says nothing about the servers. */
	serversError: string | null;
	/** False: the site's status check stopped, so nobody knows what is live. */
	statusKnown: boolean;
	/** This build is below the server's supported minimum. */
	updateRequired: boolean;
}

/** Busiest live servers first. */
export const topServers = (servers: ServerView[], max = MAX_SERVERS) =>
	servers
		.filter((s) => s.live && s.state)
		.sort((a, b) => (b.state?.players ?? 0) - (a.state?.players ?? 0))
		.slice(0, max);

/**
 * What the player reads about a failed request: the API's own sentence, and
 * plain words for a lost connection, a timeout or a proxy's error page (the
 * browser's own text is "Failed to fetch").
 */
function reason(result: PromiseSettledResult<unknown>): string | null {
	if (result.status === "fulfilled") {
		return null;
	}
	const error: unknown = result.reason;
	return error instanceof ApiError && !error.code.startsWith("HTTP_")
		? error.message
		: "titan.tf did not answer.";
}

/** Everything the popup shows, loaded in parallel; partial failures degrade. */
export async function loadPopupData(
	api: ApiClient,
	version: string
): Promise<PopupData> {
	const [count, list, me, versions] = await Promise.allSettled([
		api.get<PlayerCount>("/api/servers/playercount"),
		api.get<ServerList>("/api/servers"),
		// Null (200) when signed out, and only what the popup shows: `/viewer`
		// would also send the SteamID, settings and more.
		api.get<ViewerBrief | null>("/api/core/viewer/brief"),
		api.get<ClientVersionsResponse>("/api/client-versions"),
	]);
	const account = me.status === "fulfilled" ? me.value : null;
	// A signed-out answer (null) is an answer too: the sign-in stays.
	const failed = [count, list, me].every((r) => r.status === "rejected");
	return {
		count: count.status === "fulfilled" ? count.value : null,
		error: failed ? "titan.tf is unreachable." : null,
		me: account,
		meError: reason(me),
		servers: list.status === "fulfilled" ? topServers(list.value.servers) : [],
		serversError: reason(list),
		statusKnown:
			list.status !== "fulfilled" || list.value.statusKnown !== false,
		updateRequired:
			versions.status === "fulfilled" &&
			isClientOutdated("extension", version, versions.value.minimum),
	};
}
