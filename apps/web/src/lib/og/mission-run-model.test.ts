/// <reference types="bun" />

import { describe, expect, mock, test } from "bun:test";
import type { MissionRunDetail } from "@hype/contracts/mission-runs";

mock.module("@/env", () => ({
	ENV: { NEXT_PUBLIC_APP_URL: "https://titan.tf" },
}));

const { missionRunCard } = await import("./mission-run-model");

const RUN: MissionRunDetail = {
	completedAt: "2026-12-01T00:00:00.000Z",
	id: "6769f0000000000000000abc",
	lostTries: 0,
	mission: {
		id: "mvm_coaltown",
		map: "mvm_coaltown",
		name: "Crash Course",
		tier: "normal",
	},
	mode: "normal",
	players: [],
	seconds: 754,
	stats: [],
	status: "ranked",
	teamSize: 6,
	tries: [],
	waves: 6,
};

const textOf = (run: Partial<MissionRunDetail>) =>
	missionRunCard({ ...RUN, ...run }).text;

describe("the card of an MvM run", () => {
	test("has the mission, the time, the team and the waves", () => {
		const card = missionRunCard(RUN, "/maps/coaltown.jpg");
		expect(card.title).toBe("Crash Course");
		expect(card.art).toEqual({ kind: "cover", src: "/maps/coaltown.jpg" });
		expect(card.facts).toEqual([
			{ label: "Time", value: "12:34" },
			{ label: "Team", value: "6 players" },
			{ label: "Waves", value: "6" },
		]);
		expect(String(card.text)).not.toContain(".");
	});

	test("says how it was played", () => {
		expect(textOf({ mode: "x1000-extended" })).toEndWith(
			". x1000, extended upgrades"
		);
		expect(textOf({ mods: ["chaos", "fast"], mode: "x1000" })).toEndWith(
			". x1000. Chaos, Fast mode"
		);
	});

	test("says why it has no rank, as its page does", () => {
		expect(
			textOf({ invalid: { reason: "noclip", wave: 2 }, status: "invalid" })
		).toEndWith(". Invalid: Noclip, wave 2");
		expect(textOf({ status: "unranked", unranked: "cheats" })).toEndWith(
			". Not ranked: Cheats were on"
		);
	});

	test("does not call the whole length of an old run its time", () => {
		const card = missionRunCard({ ...RUN, status: "older" });
		expect(card.facts?.[0]).toEqual({ label: "Whole run", value: "12:34" });
		expect(card.text).toEndWith(". From before the ranked rules");
	});

	test("leaves out a time nobody saved", () => {
		expect(
			missionRunCard({ ...RUN, seconds: null }).facts?.map(({ label }) => label)
		).toEqual(["Team", "Waves"]);
	});
});
