// How many players are around (legacy load_playercount.php), for the browser
// extension and the phone app.
import { GameServerModel, ProfileModel } from "@hype/db";

import { getLivePings } from "./live";
import { LISTED_SERVERS } from "./servers-live";

/** Web users active within 30 min (legacy: lastseen_web within 1800 s). */
const WEB_ONLINE_SECONDS = 1800;

/**
 * `web`: users of the website (30 min). `ingame`: players + connecting on the
 * listed servers. `total`: everyone once, also who plays with the website open.
 */
export async function getPlayerCount(now = Date.now()) {
	const listed = await GameServerModel.find(LISTED_SERVERS)
		.select("_id")
		.lean();
	const [web, pings] = await Promise.all([
		ProfileModel.find({
			lastSeenWebAt: { $gt: new Date(now - WEB_ONLINE_SECONDS * 1000) },
		})
			.select("steamId")
			.lean<{ steamId?: string }[]>(),
		getLivePings(
			now,
			listed.map((n) => n._id)
		),
	]);
	const ingame = pings.reduce((sum, p) => sum + p.players + p.connecting, 0);
	const playing = new Set(
		pings.flatMap((p) => p.playerList.map((player) => player.steamId))
	);
	const webOnly = web.filter((u) => !(u.steamId && playing.has(u.steamId)));
	return {
		ingame,
		servers: pings.length,
		total: webOnly.length + ingame,
		web: web.length,
	};
}
