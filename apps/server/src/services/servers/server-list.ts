// The public server list, once for everybody who asks within two seconds.
import { cached } from "../stats/cache";
import { getServerViews } from "./live";

/** Freshness of the shared server-browser payload (A2S polls every 15 s, plugin events at once). */
const SERVER_LIST_TTL_MS = 2000;

/**
 * The full list's views, viewer-independent and polled every 5 s by every
 * open browser tab: one computation per SERVER_LIST_TTL_MS per process
 * (in-flight dedupe). The serialised body of each region (at most 9) lives on
 * the same entry, so it expires with the views it was built from.
 */
export const serverList = () =>
	cached("servers:views", SERVER_LIST_TTL_MS, async () => ({
		...(await getServerViews()),
		bodies: new Map<string, string>(),
		computedAt: new Date().toISOString(),
	}));

/** The listed servers `steamId` sponsors now, as the list shows them (#1169). */
export async function sponsoredServers(steamId: string) {
	const { views } = await serverList();
	return views.filter((view) => view.sponsor?.steamId === steamId);
}
