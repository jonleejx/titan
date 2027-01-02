// The missions of one game server for staff: which pools reach it, whether
// each mission plays there, and where that comes from. Pure; tests:
// mission-server.test.ts.
import {
	type FinalMission,
	type MissionOrigin,
	type MissionTargetRow,
	missionKey,
	type ServerMissionList,
	type ServerMissionLoad,
} from "@hype/contracts/staff-mission-pools";

import type { ListFilter } from "@/components/admin/kit/list-tools-rows";
import type { Tone } from "@/components/admin/kit/status-pill";
import { countLabel } from "@/lib/format";

import { groupByMap, type MapGroup } from "./mission-draft";
import { missionText } from "./mission-words";

/** The places with a pool that reach a server; a later one wins. */
export const serverLayers = (
	targets: readonly MissionTargetRow[],
	serverId: string
): MissionTargetRow[] =>
	targets.filter(
		(row) => row.poolId !== null && row.serverIds.includes(serverId)
	);

/** A game server with the pools that reach it. */
export interface MissionServer {
	id: string;
	layers: MissionTargetRow[];
	name: string;
}

/** Every game server, in the order of the API. */
export const missionServers = (
	targets: readonly MissionTargetRow[]
): MissionServer[] =>
	targets.flatMap(({ name, target }) =>
		target.scope === "server"
			? [
					{
						id: target.serverId,
						layers: serverLayers(targets, target.serverId),
						name,
					},
				]
			: []
	);

/** Why a pool reaches a server. */
export function layerPlace({ name, target }: MissionTargetRow): string {
	if (target.scope === "template") {
		return `template ${name}`;
	}
	return target.scope === "server" ? "its own" : "all servers";
}

/** "Base (all servers), then Weekend (template MvM)". */
export function layersText(layers: readonly MissionTargetRow[]): string {
	const pools = layers.map((row) => `${row.poolName} (${layerPlace(row)})`);
	return pools.length > 0
		? pools.join(", then ")
		: "No pool: every installed mission";
}

const ORIGINS: Record<MissionOrigin, string> = {
	global: "From the pool for all servers",
	installed: "In no pool that reaches this server",
	server: "From its own pool",
	template: "From the pool of its template",
};

/** "From its own pool, Weekend". */
export function originText(
	origin: MissionOrigin,
	layers: readonly MissionTargetRow[]
): string {
	const pool = layers.find(({ target }) => target.scope === origin)?.poolName;
	return pool ? `${ORIGINS[origin]}, ${pool}` : ORIGINS[origin];
}

/** What becomes of a mission on a server. */
export type FinalState =
	"file" | "nav" | "off" | "otherMap" | "plays" | "rafmod";

export const FINAL_STATES: Record<FinalState, { label: string; tone: Tone }> = {
	file: { label: "File missing", tone: "bad" },
	nav: { label: "No nav file", tone: "bad" },
	off: { label: "Off", tone: "neutral" },
	otherMap: { label: "Map not played", tone: "neutral" },
	plays: { label: "Plays", tone: "good" },
	rafmod: { label: "Needs rafmod", tone: "wait" },
};

const BLOCKED: readonly FinalState[] = ["file", "nav", "rafmod"];

export interface FinalRow {
	entry: FinalMission;
	origin: string;
	state: FinalState;
}

/** Every mission with what becomes of it on this server. */
export function finalRows(
	{ load, maps, missions, nothingOn, warnings }: ServerMissionList,
	layers: readonly MissionTargetRow[]
): FinalRow[] {
	const played = maps ? new Set(maps) : null;
	const allOff = new Set(nothingOn);
	const missing = new Set((load?.missing ?? []).map(missionKey));
	const noNav = new Set(
		warnings.filter(({ kind }) => kind === "nav").map(({ map }) => map)
	);
	const stateOf = (mission: FinalMission): FinalState => {
		const map = mission.map.toLowerCase();
		if (played && !played.has(map)) {
			return "otherMap";
		}
		// A map with nothing on plays every mission it has.
		if (!(mission.on || allOff.has(map))) {
			return "off";
		}
		if (noNav.has(map)) {
			return "nav";
		}
		if (load && !load.rafmod && mission.needsRafmod) {
			return "rafmod";
		}
		// The server fetches a file titan keeps together with the new list.
		const fetches = mission.sha256 !== null && !load?.current;
		return missing.has(missionKey(mission.name)) && !fetches ? "file" : "plays";
	};
	return missions.map((mission) => ({
		entry: mission,
		origin: originText(mission.origin, layers),
		state: stateOf(mission),
	}));
}

export const FINAL_FILTERS: readonly ListFilter<FinalRow>[] = [
	{ label: "Plays", match: (row) => row.state === "plays", value: "plays" },
	{
		label: "On, cannot play",
		match: (row) => BLOCKED.includes(row.state),
		value: "blocked",
	},
	{ label: "Off", match: (row) => row.state === "off", value: "off" },
	{
		label: "Map not played",
		match: (row) => row.state === "otherMap",
		value: "other-map",
	},
];

/** Everything of a row that the search reads. */
export const finalText = ({ entry, origin, state }: FinalRow): string =>
	`${missionText({ ...entry, maker: null })} ${origin} ${FINAL_STATES[state].label}`;

const isOtherMap = ({ rows }: MapGroup<FinalRow>) =>
	rows[0]?.state === "otherMap";

/** By map: the maps the server plays first. */
export const finalGroups = (rows: readonly FinalRow[]): MapGroup<FinalRow>[] =>
	groupByMap(rows).sort(
		(a, b) => Number(isOtherMap(a)) - Number(isOtherMap(b))
	);

/** The line below a map; `rows` are all its missions. */
export function mapLine(
	rows: readonly FinalRow[],
	shown: number,
	nothingOn: boolean
): { line: string; warn: boolean } {
	const plays = rows.filter((row) => row.state === "plays").length;
	const some = shown === rows.length ? "" : `, ${shown} shown`;
	if (rows[0]?.state === "otherMap") {
		return { line: `This server does not play this map${some}`, warn: false };
	}
	if (nothingOn) {
		return {
			line: `Nothing is on, so every installed one plays${some}`,
			warn: true,
		};
	}
	const verb = rows.length === 1 ? "plays" : "play";
	return {
		line: `${plays} of ${countLabel(rows.length, "mission")} ${verb}${some}`,
		warn: plays === 0,
	};
}

/** What titan knows about the Mann vs. Machine maps of a server. */
export function mapsText(maps: readonly string[] | null): string {
	if (!maps) {
		return "This server has no map pool, so the missions of every map are here.";
	}
	const count = maps.filter((map) => map.startsWith("mvm_")).length;
	return count > 0
		? `Its map pool has ${countLabel(count, "Mann vs. Machine map")}.`
		: "Its map pool has no Mann vs. Machine map, so none of these play there.";
}

/** "a, b and 4 more"; null when every file is there. */
export function missingText({
	missing,
	missingCount,
}: Pick<ServerMissionLoad, "missing" | "missingCount">): string | null {
	const more = missingCount - missing.length;
	if (missing.length === 0) {
		return missingCount > 0 ? countLabel(missingCount, "file") : null;
	}
	return more > 0
		? `${missing.join(", ")} and ${more} more`
		: missing.join(", ");
}
