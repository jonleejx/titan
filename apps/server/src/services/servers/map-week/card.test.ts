// The map of the week follows its map to a new version (titantf/titan#3176).
import { describe, expect, test } from "bun:test";
import type { MapSummary } from "@hype/contracts/maps";
import { groupMapVersions } from "@hype/contracts/maps-versions";

import { EMPTY_RATING } from "../../maps/rating";
import { familyItem } from "../../maps/versions";
import { weekCard } from "./card";

const map = (
	name: string,
	rotationServers = 0,
	playersNow = 0
): MapSummary => ({
	addedAt: null,
	cover: null,
	creators: [],
	last30: { peakPlayers: 0, secondsPlayed: 0, uniquePlayers: 0 },
	mode: "cp",
	name,
	playersNow,
	rating: EMPTY_RATING,
	rotationServers,
	serversNow: 0,
	title: name,
});

const groups = (...maps: MapSummary[]) =>
	groupMapVersions(maps).flatMap((family) => {
		const item = familyItem(family, {
			allTime: new Map(),
			arrivals: new Map(),
			week: new Map(),
		});
		return item ? [{ family, item }] : [];
	});

describe("the card of the map of the week", () => {
	test("is the version our servers play now", () => {
		const card = weekCard(
			groups(map("cp_orange_a3", 0, 2), map("cp_orange_a3b", 2, 5)),
			"CP_orange_a3"
		);
		expect(card?.name).toBe("cp_orange_a3b");
		expect(card?.rotationServers).toBe(2);
		expect(card?.playersNow).toBe(7);
		expect(card).not.toHaveProperty("versions");
	});

	test("stays the picked version while that one is in rotation", () => {
		const all = groups(map("cp_orange_a3", 1), map("cp_orange_a3b", 2));
		expect(weekCard(all, "cp_orange_a3")?.name).toBe("cp_orange_a3");
	});

	test("stays a picked version our servers do not have yet", () => {
		const all = groups(map("cp_orange_a3", 1), map("cp_orange_a3b"));
		expect(weekCard(all, "cp_orange_a3b")?.name).toBe("cp_orange_a3b");
	});

	test("is null for a map nobody knows", () => {
		expect(weekCard(groups(map("cp_orange_a3")), "cp_lemon")).toBeNull();
	});
});
