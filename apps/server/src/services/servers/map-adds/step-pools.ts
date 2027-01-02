// The map in the lists that say what plays (titantf/titan#1489): the map
// list, the picked map pools, and its missions in the mission pools of the
// same places. All of it takes effect at the next map change of a server.
import { baseName, MAP_ADD_MISSIONS_MAX } from "@hype/contracts/staff-map-adds";
import { type PoolMap, playedMaps } from "@hype/contracts/staff-map-pools";
import { type MapAddRow, NewMapModel } from "@hype/db";
import { withTransaction } from "@hype/db/lib/tx";

import { isDomainError } from "../../../lib/errors";
import { logStaffAction } from "../../admin/logs";
import { assertServersWithinScope } from "../../admin/server-scope";
import { getPool, POOL_CHANGED, savePool } from "../map-pools";
import { addMissionToPools } from "../mission-pools/add";
import type { LogSave } from "../templates/shared";
import { missionText } from "./check";
import { MapAddRefused } from "./errors";
import { missionOf } from "./mission";
import { NAME_IGNORES_CASE } from "./names";
import { readFile } from "./parts";
import { placesOf, reachOf } from "./places";
import { countOf, done, type MapAddStepRun, skipped } from "./step";

const SAVE_TRIES = 3;
const NOT_FOUND = 404;

/** The map list staff and players pick maps from. */
export const recordStep: MapAddStepRun = async ({ row: { map } }) => {
	if (await NewMapModel.exists({ map }).collation(NAME_IGNORES_CASE)) {
		return done(`${map} was in the map list already.`);
	}
	await NewMapModel.create({ addedAt: new Date(), map });
	return done(`${map} is in the map list.`);
};

const modeOf = (map: string): string =>
	map.slice(0, map.indexOf("_") + 1).toLowerCase();

/**
 * The vote group a new map belongs to: the one with most maps of its kind
 * ("koth_"). In a pool where every map has a group it must get one, because
 * the first map without one would become the whole map cycle (cycleMaps in
 * ../map-pools/game-read).
 */
export function groupFor(maps: readonly PoolMap[], map: string): string {
	const grouped = maps.filter((entry) => entry.group);
	const alike = grouped.filter((entry) => modeOf(entry.map) === modeOf(map));
	const allGrouped = grouped.length === maps.length;
	const from = alike.length > 0 || !allGrouped ? alike : grouped;
	const counts = new Map<string, number>();
	for (const { group } of from) {
		counts.set(group, (counts.get(group) ?? 0) + 1);
	}
	const [best] = [...counts].toSorted((a, b) => b[1] - a[1]);
	return best?.[0] ?? "";
}

/** "off": the pool has the map, or its category, switched off. */
type PoolResult = "added" | "gone" | "had" | "off";

async function addToPool(
	poolId: string,
	map: string,
	log: LogSave
): Promise<PoolResult> {
	for (let tries = 1; ; tries += 1) {
		try {
			// biome-ignore lint/performance/noAwaitInLoops: read again after somebody else's save
			const pool = await getPool(poolId);
			const played = playedMaps(pool);
			const isMap = (entry: PoolMap) => entry.map.toLowerCase() === map;
			if (pool.maps.some(isMap)) {
				return played.some(isMap) ? "had" : "off";
			}
			const group = groupFor(played, map);
			const added = { group, map, offMissions: [] };
			await savePool(
				poolId,
				pool.revision,
				{ maps: [...pool.maps, added] },
				log
			);
			return "added";
		} catch (error) {
			if (isDomainError(error) && error.status === NOT_FOUND) {
				return "gone";
			}
			const changed = isDomainError(error) && error.code === POOL_CHANGED.code;
			if (!changed || tries >= SAVE_TRIES) {
				throw error;
			}
		}
	}
}

/** A mission file, whole: it is small. */
async function readMission(
	row: MapAddRow,
	file: MapAddRow["files"][number]
): Promise<Buffer> {
	const chunks: Uint8Array[] = [];
	for await (const chunk of readFile(String(row._id), file)) {
		chunks.push(chunk);
	}
	return Buffer.concat(chunks);
}

/** The missions that came with the map, on where the map goes. */
async function addMissions(row: MapAddRow, log: LogSave): Promise<number> {
	const files = row.files
		.filter((file) => file.kind === "pop")
		.slice(0, MAP_ADD_MISSIONS_MAX);
	if (files.length === 0) {
		return 0;
	}
	const { missionTargets } = await reachOf(placesOf(row));
	if (missionTargets.length === 0) {
		throw new MapAddRefused(
			"No server plays the pools you picked, so its missions have no place to go. Give one of the pools to a server or a template, then press Retry."
		);
	}
	for (const file of files) {
		// biome-ignore lint/performance/noAwaitInLoops: one mission after the other
		const bytes = await readMission(row, file);
		const mission = missionOf(row.map, baseName(file.name), missionText(bytes));
		await withTransaction((session) =>
			addMissionToPools(
				{
					log,
					mayChange: (serverIds) =>
						assertServersWithinScope(row.actor, serverIds),
					mission,
					targets: missionTargets,
				},
				session
			)
		);
	}
	return files.length;
}

export const poolsStep: MapAddStepRun = async (run) => {
	const { row } = run;
	// Each save names who added the map, as if done by hand.
	const log: LogSave = (line, session) =>
		logStaffAction(row.actor, line, { session });
	const pools = { added: 0, gone: 0, had: 0, off: 0 };
	for (const poolId of row.poolIds) {
		// biome-ignore lint/performance/noAwaitInLoops: stops when staff retried
		await run.mayGoOn();
		const result = await addToPool(String(poolId), row.map, log);
		pools[result] += 1;
	}
	await run.mayGoOn();
	const missions = await addMissions(row, log);
	if (row.poolIds.length === 0 && missions === 0) {
		return skipped("No pool was picked.");
	}
	const { added, gone, had, off } = pools;
	const plays = [
		added > 0 ? `Added to ${countOf(added, "pool")}` : "",
		had > 0 ? `${countOf(had, "pool")} had it already` : "",
		missions > 0 ? `${countOf(missions, "mission")} switched on` : "",
	].filter(Boolean);
	const text = [
		plays.length > 0 ? `${plays.join(", ")}, from the next map change.` : "",
		off > 0 ? `Switched off in ${countOf(off, "pool")}, so it stays off.` : "",
		gone > 0 ? `${countOf(gone, "pool")} no longer exists.` : "",
	];
	return done(text.filter(Boolean).join(" "));
};
