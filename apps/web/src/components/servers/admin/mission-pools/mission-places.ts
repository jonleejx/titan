// The ticks of "Where it plays" before they are saved: what a save changes,
// and how that reads. Pure; tests: mission-places.test.ts.
import {
	type MissionPoolPlaces,
	type MissionPoolPlacesBody,
	type MissionTargetRow,
	missionTargetKey,
} from "@hype/contracts/staff-mission-pools";

import { serversReached } from "@/components/admin/mission-submissions/submission-text";

import { nameList, placeName, playsOn } from "./mission-words";

/** What was ticked or cleared and is not saved yet, by `missionTargetKey`. */
export type PlaceTicks = Readonly<Record<string, boolean>>;

type Rows = readonly MissionTargetRow[];

const keyOf = ({ target }: MissionTargetRow) => missionTargetKey(target);

export const isTicked = (
	pool: MissionPoolPlaces,
	row: MissionTargetRow,
	ticks: PlaceTicks
): boolean => ticks[keyOf(row)] ?? playsOn(pool, row);

/**
 * The ticks that still change something. One that says what is saved already
 * goes: kept, it would undo what other staff save there later.
 */
export function liveTicks(
	pool: MissionPoolPlaces,
	rows: Rows,
	ticks: PlaceTicks
): PlaceTicks {
	const saved = new Map(rows.map((row) => [keyOf(row), playsOn(pool, row)]));
	const all = Object.entries(ticks);
	const live = all.filter(
		([key, on]) => saved.has(key) && saved.get(key) !== on
	);
	return live.length === all.length ? ticks : Object.fromEntries(live);
}

/** What a save of the places does. */
export interface PlacesChange {
	body: MissionPoolPlacesBody;
	/** Servers it reaches, each one once. */
	servers: number;
	starts: MissionTargetRow[];
	stops: MissionTargetRow[];
}

/** The save these ticks ask for; null when they change nothing. */
export function placesChange(
	pool: MissionPoolPlaces,
	rows: Rows,
	ticks: PlaceTicks
): PlacesChange | null {
	const changed = rows.filter(
		(row) => isTicked(pool, row, ticks) !== playsOn(pool, row)
	);
	if (changed.length === 0) {
		return null;
	}
	const starts = changed.filter((row) => !playsOn(pool, row));
	const stops = changed.filter((row) => playsOn(pool, row));
	const off = new Set(stops.map(keyOf));
	const { forAll, serverIds, templateIds } = pool;
	return {
		body: {
			forAll: forAll
				? !off.has(missionTargetKey({ scope: "global" }))
				: starts.some(({ target }) => target.scope === "global"),
			serverIds: [
				...serverIds.filter(
					(serverId) =>
						!off.has(missionTargetKey({ scope: "server", serverId }))
				),
				...starts.flatMap(({ target }) =>
					target.scope === "server" ? [target.serverId] : []
				),
			],
			templateIds: [
				...templateIds.filter(
					(templateId) =>
						!off.has(missionTargetKey({ scope: "template", templateId }))
				),
				...starts.flatMap(({ target }) =>
					target.scope === "template" ? [target.templateId] : []
				),
			],
			was: { forAll, serverIds, templateIds },
		},
		servers: serversReached(rows, new Set(changed.map(keyOf))).size,
		starts,
		stops,
	};
}

const namesOf = (rows: Rows) => nameList(rows.map(placeName));

/** One line per thing a save does, for the question before it. */
export function changeLines({ starts, stops }: PlacesChange): string[] {
	const free = starts.filter((row) => row.poolName === null);
	const replaced = new Map<string, MissionTargetRow[]>();
	for (const row of starts) {
		if (row.poolName !== null) {
			replaced.set(row.poolName, [...(replaced.get(row.poolName) ?? []), row]);
		}
	}
	return [
		...(free.length > 0 ? [`Starts on ${namesOf(free)}.`] : []),
		...[...replaced].map(
			([name, rows]) => `Replaces ${name} on ${namesOf(rows)}.`
		),
		...(stops.length > 0 ? [`Stops on ${namesOf(stops)}.`] : []),
		...(stops.some(({ target }) => target.scope === "global")
			? [
					"Servers that no other pool reaches then play every mission installed there.",
				]
			: []),
	];
}

/** When the servers get it. */
export function reachText(servers: number): string {
	if (servers === 0) {
		return "No server is on it yet, so nothing changes for now.";
	}
	return servers === 1
		? "1 server gets the change at its next map change."
		: `${servers} servers get the change at their next map change.`;
}

/** What a place plays now, or what a save changes there. */
export function placeNote(
	pool: MissionPoolPlaces,
	row: MissionTargetRow,
	ticked: boolean
): string {
	const plays = playsOn(pool, row);
	if (plays) {
		return ticked ? "Plays this pool" : "Stops when you save";
	}
	if (ticked) {
		return row.poolName
			? `Replaces ${row.poolName} when you save`
			: "Starts when you save";
	}
	if (row.poolName) {
		return `Plays ${row.poolName}`;
	}
	return row.target.scope === "global"
		? "No pool for all servers"
		: "No pool of its own";
}
