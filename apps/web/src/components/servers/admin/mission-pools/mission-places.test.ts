import { describe, expect, test } from "bun:test";

import type {
	MissionPoolPlaces,
	MissionTargetRow,
} from "@hype/contracts/staff-mission-pools";

import {
	changeLines,
	isTicked,
	liveTicks,
	placeNote,
	placesChange,
	reachText,
} from "./mission-places";

const ALL: MissionTargetRow = {
	name: "All servers",
	poolId: null,
	poolName: null,
	serverIds: ["s1", "s2"],
	target: { scope: "global" },
};
const TEMPLATE: MissionTargetRow = {
	name: "MvM",
	poolId: "other",
	poolName: "Weekend",
	serverIds: ["s1"],
	target: { scope: "template", templateId: "t1" },
};
const server = (
	serverId: string,
	poolName: string | null = null
): MissionTargetRow => ({
	name: `Tokyo ${serverId}`,
	poolId: poolName,
	poolName,
	serverIds: [serverId],
	target: { scope: "server", serverId },
});
const ONE = server("s1");
const TWO = server("s2", "This pool");
const ROWS = [ALL, TEMPLATE, ONE, TWO];

/** Plays on the second server, and on one that is not listed any more. */
const POOL: MissionPoolPlaces = {
	forAll: false,
	serverIds: ["s2", "gone"],
	templateIds: [],
};

const changeOf = (ticks: Record<string, boolean>, pool = POOL) => {
	const change = placesChange(pool, ROWS, ticks);
	if (!change) {
		throw new Error("These ticks change nothing");
	}
	return change;
};

describe("where a mission pool plays", () => {
	test("puts the pool on and takes it off, and sends what it started from", () => {
		const ticks = { global: true, "server s2": false, "template t1": true };
		const change = changeOf(ticks);
		expect(change.body).toEqual({
			forAll: true,
			serverIds: ["gone"],
			templateIds: ["t1"],
			was: POOL,
		});
		expect(change.servers).toBe(2);
		expect(changeLines(change)).toEqual([
			"Starts on All servers.",
			"Replaces Weekend on Template MvM.",
			"Stops on Tokyo s2.",
		]);
	});

	test("one more server leaves the other places alone", () => {
		const { body, servers } = changeOf({ "server s1": true });
		expect(body.serverIds).toEqual(["s2", "gone", "s1"]);
		expect(body.forAll).toBe(false);
		expect(servers).toBe(1);
	});

	test("says what plays once no pool is for all servers", () => {
		const pool = { ...POOL, forAll: true };
		const change = changeOf({ global: false }, pool);
		expect(change.body.forAll).toBe(false);
		expect(changeLines(change)).toEqual([
			"Stops on All servers.",
			"Servers that no other pool reaches then play every mission installed there.",
		]);
	});

	test("a tick that says what is saved is no change and does not stay", () => {
		const ticks = { "server s1": true, "server s2": true, unknown: true };
		expect(placesChange(POOL, ROWS, { "server s2": true })).toBeNull();
		expect(liveTicks(POOL, ROWS, ticks)).toEqual({ "server s1": true });
		const live = { "server s1": true };
		expect(liveTicks(POOL, ROWS, live)).toBe(live);
		// Other staff saved the same: nothing of it may come back later.
		const saved = { ...POOL, serverIds: ["s1", "s2"] };
		expect(liveTicks(saved, ROWS, live)).toEqual({});
	});

	test("says for each place what plays there or what a save does", () => {
		expect(isTicked(POOL, TWO, {})).toBe(true);
		expect(isTicked(POOL, TWO, { "server s2": false })).toBe(false);
		expect(placeNote(POOL, TWO, true)).toBe("Plays this pool");
		expect(placeNote(POOL, TWO, false)).toBe("Stops when you save");
		expect(placeNote(POOL, ONE, false)).toBe("No pool of its own");
		expect(placeNote(POOL, ONE, true)).toBe("Starts when you save");
		expect(placeNote(POOL, TEMPLATE, false)).toBe("Plays Weekend");
		expect(placeNote(POOL, TEMPLATE, true)).toBe(
			"Replaces Weekend when you save"
		);
		expect(placeNote(POOL, ALL, false)).toBe("No pool for all servers");
	});

	test("says how many servers get it", () => {
		expect(reachText(0)).toContain("nothing changes for now");
		expect(reachText(1)).toBe(
			"1 server gets the change at its next map change."
		);
		expect(reachText(4)).toBe(
			"4 servers get the change at their next map change."
		);
	});
});
