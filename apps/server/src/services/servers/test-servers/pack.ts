// What goes on a test server (titantf/titan#667): SourceMod, REST in Pawn and
// the Titan plugins of the plugins-stable release, the one the live servers
// run (../hosts/titan-pack.ts). It gets no Game API token, so titan-api stays
// offline and nothing on it reaches real accounts; the plugins that need one
// are left out. Doing it twice is safe.
import { randomBytes } from "node:crypto";

import { hostCall } from "../hosts/client";
import type { HostTarget } from "../hosts/targets";
import {
	pluginPaths,
	putRelease,
	type Release,
	readRelease,
	STEP_TIMEOUT_MS,
	upload,
} from "../hosts/titan-pack";

export { RIPEXT } from "../hosts/titan-pack";

const HOSTNAME = "titan.tf | Test Server";
const START_MAP = "koth_viaduct";
const MAPS = [
	START_MAP,
	"koth_harvest_final",
	"cp_badlands",
	"pl_badwater",
	"pl_upward",
	"ctf_2fort",
];
const BOTS = 8;

/**
 * The Titan plugins that run without a Game API token, as game/server/setup.sh
 * picks them. titan-admin must stay out: without one it kicks everyone.
 */
const PLUGINS = pluginPaths([
	"brofist",
	"sm_dev_cmds",
	"titan-api",
	"titan-chat",
	"titan-chattag",
	"titan-law",
	"titan-lock",
	"titan-maps",
	"titan-modes",
	"titan-mvm",
	"titan-seasonal",
	"titan-server",
]);

const SERVER_CFG = `// Titan test server. A reset or a new setup writes this file again.
// The join and RCON passwords are Alchemy settings, never in this file.
hostname "${HOSTNAME}"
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
// Bots only: they play without a human, and Alchemy does not count them, so auto-stop still works.
tf_allow_server_hibernation 0
tf_bot_quota_mode normal
tf_bot_join_after_player 0
tf_bot_quota ${BOTS}
log on
sv_logecho 1
sv_logfile 1
`;

/** The start settings Alchemy puts on the command line. */
export const startSettings = () => ({
	SRCDS_HOSTNAME: HOSTNAME,
	SRCDS_PW: randomBytes(8).toString("hex"),
	SRCDS_STARTMAP: START_MAP,
});

/** The release a plugins-stable manifest names; throws when it is not one. */
export const releaseOf = (manifest: unknown): Release =>
	readRelease(manifest, PLUGINS);

/**
 * Put everything on the server and start its game again with a new join
 * password. The game must have run once. Answers the version that is on it.
 */
export async function installPack(
	target: HostTarget,
	signal: AbortSignal
): Promise<string> {
	const version = await putRelease(target, PLUGINS, signal);
	await upload(
		target,
		"tf/cfg",
		[
			{ data: new Blob([SERVER_CFG]), name: "server.cfg" },
			{ data: new Blob([`${MAPS.join("\n")}\n`]), name: "mapcycle.txt" },
		],
		signal
	);
	// The new password makes Alchemy start the game again by itself.
	await hostCall(target, "PATCH", "", {
		json: { variables: startSettings() },
		signal,
		timeoutMs: STEP_TIMEOUT_MS,
	});
	return version;
}
