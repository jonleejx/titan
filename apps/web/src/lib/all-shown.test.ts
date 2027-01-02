import { describe, expect, test } from "bun:test";

import { allShown } from "./all-shown";

const row = (steamId: string) => ({ player: { steamId } });

describe("allShown", () => {
	const board = [row("1"), row("2"), row("3")];

	test("the same players again are on the board", () => {
		expect(allShown([row("2"), row("3")], board)).toBe(true);
		expect(allShown([], board)).toBe(true);
	});

	test("one player further down makes the table worth showing", () => {
		expect(allShown([row("3"), row("4")], board)).toBe(false);
		expect(allShown([row("4")], [])).toBe(false);
	});

	test("a player without a site profile counts by SteamID", () => {
		const bare = (steamId: string) => ({ player: null, steamId });
		expect(allShown([bare("2"), bare("9")], [...board, bare("9")])).toBe(true);
		expect(allShown([bare("9")], board)).toBe(false);
	});
});
