import { describe, expect, test } from "bun:test";

import type {
	FinalMission,
	MissionTargetRow,
	ServerMissionList,
	ServerMissionLoad,
} from "@hype/contracts/staff-mission-pools";

import {
	FINAL_FILTERS,
	finalGroups,
	finalRows,
	finalText,
	layersText,
	mapLine,
	mapsText,
	missingText,
	missionServers,
	originText,
	serverLayers,
} from "./mission-server";

const place = (
	target: MissionTargetRow["target"],
	name: string,
	poolName: string | null,
	serverIds: string[]
): MissionTargetRow => ({
	name,
	poolId: poolName,
	poolName,
	serverIds,
	target,
});
const TARGETS = [
	place({ scope: "global" }, "All servers", "Base", ["s1", "s2"]),
	place({ scope: "template", templateId: "t1" }, "MvM", "Weekend", ["s1"]),
	place({ scope: "template", templateId: "t2" }, "Empty", null, ["s2"]),
	place({ scope: "server", serverId: "s1" }, "Tokyo 1", "Test", ["s1"]),
	place({ scope: "server", serverId: "s2" }, "Tokyo 2", null, ["s2"]),
];

const mission = (
	name: string,
	patch: Partial<FinalMission> = {}
): FinalMission => ({
	label: name,
	makerId: null,
	map: name.slice(0, "mvm_X".length),
	name,
	needsRafmod: false,
	on: true,
	origin: "global",
	sha256: null,
	source: "stock",
	tier: "normal",
	waves: 6,
	weight: 1,
	...patch,
});
const LOAD: ServerMissionLoad = {
	at: "2026-12-28T21:04:00.000Z",
	current: true,
	installedOff: 0,
	map: "mvm_x",
	missing: [],
	missingCount: 0,
	offered: 1,
	playable: 4,
	rafmod: true,
};
const listOf = (patch: Partial<ServerMissionList>): ServerMissionList => ({
	load: LOAD,
	maps: null,
	missions: [],
	nothingOn: [],
	serverId: "s1",
	warnings: [],
	...patch,
});
const states = (patch: Partial<ServerMissionList>) =>
	finalRows(listOf(patch), []).map((row) => row.state);

describe("the pools of a server", () => {
	test("all servers, then its template, then its own", () => {
		expect(layersText(serverLayers(TARGETS, "s1"))).toBe(
			"Base (all servers), then Weekend (template MvM), then Test (its own)"
		);
		expect(layersText(serverLayers(TARGETS, "s2"))).toBe("Base (all servers)");
		expect(layersText([])).toBe("No pool: every installed mission");
		expect(
			missionServers(TARGETS).map(({ id, layers, name }) => [
				id,
				name,
				layers.length,
			])
		).toEqual([
			["s1", "Tokyo 1", 3],
			["s2", "Tokyo 2", 1],
		]);
	});

	test("says which pool a mission comes from", () => {
		const layers = serverLayers(TARGETS, "s1");
		expect(originText("server", layers)).toBe("From its own pool, Test");
		expect(originText("installed", layers)).toBe(
			"In no pool that reaches this server"
		);
	});
});

describe("what becomes of a mission", () => {
	test("plays, is off, or its map is not on the server", () => {
		const missions = [
			mission("mvm_X_1"),
			mission("mvm_X_2", { on: false }),
			mission("mvm_y_1"),
		];
		expect(states({ maps: ["mvm_x"], missions })).toEqual([
			"plays",
			"off",
			"otherMap",
		]);
		// Without a map pool nobody can tell which maps it has.
		expect(states({ missions })).toEqual(["plays", "off", "plays"]);
	});

	test("a map with nothing on plays all of its missions", () => {
		const missions = [mission("mvm_X_1", { on: false })];
		expect(states({ missions, nothingOn: ["mvm_x"] })).toEqual(["plays"]);
	});

	test("needs rafmod, a nav file and its own file", () => {
		const missions = [
			mission("mvm_X_1", { needsRafmod: true }),
			mission("mvm_X_2"),
			mission("mvm_y_1"),
		];
		const load = { ...LOAD, missing: ["MVM_x_2"], rafmod: false };
		expect(
			states({
				load,
				missions,
				warnings: [{ kind: "nav", map: "mvm_y", text: "No nav" }],
			})
		).toEqual(["rafmod", "file", "nav"]);
		expect(states({ load: null, missions })).toEqual([
			"plays",
			"plays",
			"plays",
		]);
	});

	test("a file titan keeps is not missing while the new list waits", () => {
		const missions = [mission("mvm_X_1", { sha256: "abc" })];
		const load = { ...LOAD, missing: ["mvm_X_1"], missingCount: 1 };
		expect(states({ load, missions })).toEqual(["file"]);
		expect(states({ load: { ...load, current: false }, missions })).toEqual([
			"plays",
		]);
	});
});

describe("the list by map", () => {
	const rows = finalRows(
		listOf({
			maps: ["mvm_y"],
			missions: [
				mission("mvm_x_1"),
				mission("mvm_y_1"),
				mission("mvm_y_2", { on: false }),
			],
		}),
		[]
	);

	test("maps the server plays come first, each with a line", () => {
		const [first, second] = finalGroups(rows);
		expect([first?.map, second?.map]).toEqual(["mvm_y", "mvm_x"]);
		expect(mapLine(first?.rows ?? [], 2, false)).toEqual({
			line: "1 of 2 missions play",
			warn: false,
		});
		expect(mapLine(first?.rows ?? [], 1, true)).toEqual({
			line: "Nothing is on, so every installed one plays, 1 shown",
			warn: true,
		});
		expect(mapLine(second?.rows ?? [], 1, false)).toEqual({
			line: "This server does not play this map",
			warn: false,
		});
	});

	test("every row is in one filter, and the search reads the state", () => {
		for (const row of rows) {
			expect(FINAL_FILTERS.filter(({ match }) => match(row))).toHaveLength(1);
		}
		expect(rows.map(finalText)[0]).toContain("Map not played");
	});
});

describe("words of the last report", () => {
	test("says what is known of its maps", () => {
		expect(mapsText(null)).toContain("has no map pool");
		expect(mapsText(["cp_dustbowl"])).toContain("no Mann vs. Machine map");
		expect(mapsText(["cp_dustbowl", "mvm_x"])).toBe(
			"Its map pool has 1 Mann vs. Machine map."
		);
	});

	test("names the missing files and counts the rest", () => {
		expect(missingText({ missing: [], missingCount: 0 })).toBeNull();
		expect(missingText({ missing: ["a", "b"], missingCount: 2 })).toBe("a, b");
		expect(missingText({ missing: ["a", "b"], missingCount: 6 })).toBe(
			"a, b and 4 more"
		);
		expect(missingText({ missing: [], missingCount: 3 })).toBe("3 files");
	});
});
