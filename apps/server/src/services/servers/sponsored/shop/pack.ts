// What goes on a server a player bought (titantf/titan#672): SourceMod, REST
// in Pawn, every Titan plugin of the release the live servers run
// (../../hosts/titan-pack.ts), a server.cfg with its name, and a Game API
// token of its own. The token is only ever in the file on that server: it is
// not logged, and no error carries it.
import { GameServerModel, type mongoose } from "@hype/db";

import { absoluteSiteUrl } from "../../../../lib/site";
import { hostCall, panelCode } from "../../hosts/client";
import type { HostTarget } from "../../hosts/targets";
import {
	pluginPaths,
	putRelease,
	STEP_TIMEOUT_MS,
	upload,
} from "../../hosts/titan-pack";
import { updateLive } from "../../live-state/store";
import { hashServerToken, rotateServerToken } from "../../tokens";

type ObjectId = mongoose.Types.ObjectId;

/**
 * Titan's own plugins as in game/plugins.txt, all but titan-hire (only for the
 * idle server), and the ones game/server/setup.sh puts on every server. Of the
 * rest, titan-mapfetch needs a helper on the machine, and the game modes and
 * old votes need maps and plugins that are not in the release.
 */
export const SHOP_PLUGINS: readonly string[] = [
	"brofist",
	"sm_dev_cmds",
	"tf2attributes",
	"titan-admin",
	"titan-api",
	"titan-autoplay",
	"titan-battlepass",
	"titan-bounty",
	"titan-casino",
	"titan-challenges",
	"titan-chat",
	"titan-chattag",
	"titan-cheats",
	"titan-consumables",
	"titan-content",
	"titan-contracts",
	"titan-cosmetics",
	"titan-deathrun",
	"titan-dodgeball",
	"titan-economy",
	"titan-effects",
	"titan-farm",
	"titan-hop",
	"titan-hud",
	"titan-hunt",
	"titan-infection",
	"titan-items",
	"titan-law",
	"titan-legends",
	"titan-lock",
	"titan-maps",
	"titan-merchants",
	"titan-missions",
	"titan-modes",
	"titan-mvm",
	"titan-mvm-challenges",
	"titan-partner",
	"titan-players",
	"titan-plus",
	"titan-quests",
	"titan-revives",
	"titan-robotweapons",
	"titan-saysounds",
	"titan-seasonal",
	"titan-server",
	"titan-spyops",
	"titan-store",
	"titan-supply",
	"titan-tanks",
	"titan-tf2loadout",
];
const PLUGINS = pluginPaths(SHOP_PLUGINS);

const API_CONFIG_DIR = "tf/addons/sourcemod/configs/titan";

/** What it plays until its template has given it a map pool. */
const MAPS = [
	"ctf_2fort",
	"cp_badlands",
	"koth_viaduct",
	"pl_upward",
	"pl_badwater",
	"koth_harvest_final",
	"cp_process_final",
];

/** Would end the quoted name, or the line it is on. */
const UNSAFE_IN_CFG_RE = /["\\\p{Cc}]/gu;

/** The server.cfg of a bought server. The player chose `name`. */
export function serverConfig(name: string): string {
	const hostname =
		name.replace(UNSAFE_IN_CFG_RE, " ").replace(/\s+/g, " ").trim() ||
		"titan.tf | Sponsored Server";
	return `// Written when the server is set up. Settings of the template come after it.
// The RCON password is an Alchemy setting, never in this file.
hostname "${hostname}"
sv_lan 0
sv_allowupload 0
sv_allowdownload 0
sv_downloadurl "https://fastdl.titan.tf/tf/"
sv_allow_point_servercommand "disallow"
sv_cheats 0
sv_pausable 0
tv_enable 0
mp_timelimit 30
mp_autoteambalance 1
log on
sv_logecho 1
sv_logfile 1
`;
}

/** As game/tf/addons/sourcemod/configs/titan/api.example.cfg. */
const apiConfig = (token: string): string => `"TitanAPI"
{
	"base_url"	"${absoluteSiteUrl("/api/game/v1")}"
	"token"	"${token}"
	"allow_insecure"	"0"
	"timeout"	"10"
	"hibernation"	"0"
	"allowed_hosts"	""
}
`;

async function putToken(
	target: HostTarget,
	token: string,
	signal: AbortSignal
): Promise<void> {
	try {
		await upload(
			target,
			API_CONFIG_DIR,
			[{ data: new Blob([apiConfig(token)]), name: "api.cfg" }],
			signal
		);
	} catch (error) {
		signal.throwIfAborted();
		// The panel's own words could repeat what was sent: its code only.
		// biome-ignore lint/style/useErrorCause: the cause has those words
		throw new Error(
			`api.cfg was not written (${panelCode(error) || "no answer"})`
		);
	}
}

/** False when a newer token was made since: the one on the server is dead. */
const holdsToken = async (serverId: ObjectId, token: string) =>
	(await GameServerModel.exists({
		_id: serverId,
		apiKeyHash: hashServerToken(token),
	})) !== null;

/** Forget the last heartbeat, so the next one is from after this setup. */
const forgetHeartbeat = (serverId: ObjectId) =>
	updateLive(serverId, (doc) => ({
		...doc,
		plugin: { ...doc.plugin, snapshotAt: null },
	}));

export interface ShopInstall {
	/** Throws when this setup has no say any more; runs before every change. */
	beforeChange: () => Promise<void>;
	name: string;
	/** Its row in the registry. */
	serverId: ObjectId;
	signal: AbortSignal;
	target: HostTarget;
}

/**
 * Put everything on a bought server and start its game again. False when it
 * has to be done again: its token was replaced or its registry row is gone.
 */
export async function installShopPack({
	beforeChange,
	name,
	serverId,
	signal,
	target,
}: ShopInstall): Promise<boolean> {
	await putRelease(target, PLUGINS, signal, beforeChange);
	await beforeChange();
	await upload(
		target,
		"tf/cfg",
		[
			{ data: new Blob([serverConfig(name)]), name: "server.cfg" },
			{ data: new Blob([`${MAPS.join("\n")}\n`]), name: "mapcycle.txt" },
		],
		signal
	);
	await beforeChange();
	// No grace: only this server had the old one, and its game starts again now.
	const token = await rotateServerToken(serverId, 0);
	if (!token) {
		return false;
	}
	await putToken(target, token, signal);
	// Two runs at once: the files of one could go with the token of the other.
	if (!(await holdsToken(serverId, token))) {
		return false;
	}
	await forgetHeartbeat(serverId);
	await beforeChange();
	await hostCall(target, "POST", "/power", {
		json: { action: "restart" },
		signal,
		timeoutMs: STEP_TIMEOUT_MS,
	});
	return true;
}
