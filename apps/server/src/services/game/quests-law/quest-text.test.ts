import { describe, expect, test } from "bun:test";

import { legacyQuestRule } from "./legacy-quest-rules";
import { OUTLIVE_TEXT } from "./outlive-quests";
import { DISPENSER_WORDS, playerQuest } from "./quest-text";

/** A quest as it is stored: its filter can be anything. */
interface StoredQuest {
	description?: string;
	filter: unknown;
	points?: number;
}

const human = { target: { kind: "human", sameTeam: false, self: false }, v: 1 };

const playersOnly = {
	gamemodes: { none: ["*MvM*", "*Machine Attacks*", "*Attack on Teufort*"] },
	...human,
};

describe("quests as players get them (titantf/titan#1607)", () => {
	test("a quest without a target kind counts real players and says so", () => {
		const stored: StoredQuest = {
			description: "Explosive Weapon Eliminations",
			filter: {},
			points: 25,
		};
		expect(playerQuest("kill", stored)).toEqual({
			description: "Explosive Weapon Eliminations (real players)",
			filter: playersOnly,
			points: 25,
		});
	});

	test("a robot quest keeps its rule and its words", () => {
		const stored: StoredQuest = {
			description: "Eliminate Robots",
			filter: { gamemodes: { any: ["MvM"] }, v: 1 },
		};
		expect(playerQuest("kill", stored)).toBe(stored);
	});

	test("the dispenser quest says who heals whom", () => {
		const filter = {
			self: { classes: ["engineer"] },
			target: { sameTeam: true, self: false },
			v: 1,
		};
		const stored: StoredQuest = { description: "Heal from Dispensers", filter };
		expect(playerQuest("heal", stored)).toEqual({
			description: DISPENSER_WORDS,
			filter,
		});
	});

	test("a robot quest asks for the name robots have (#3233)", () => {
		const named = (value: string) => ({
			gamemodes: { any: ["MvM"] },
			target: {
				kind: "robot",
				name: { caseSensitive: false, match: "contains", value },
				sameTeam: false,
				self: false,
			},
			v: 1,
		});
		const stored: StoredQuest = {
			description: "Eliminate Extended Buff Soldiers",
			filter: named("Extended Buffed Soldier"),
			points: 10,
		};
		expect(playerQuest("kill", stored)).toEqual({
			...stored,
			filter: named("Extended Buff Soldier"),
		});
		const bowmen: StoredQuest = {
			description: "Eliminate Bowman Robots",
			filter: named("Bowman"),
		};
		expect(playerQuest("kill", bowmen)).toBe(bowmen);
		expect(String(legacyQuestRule(92)?.parameters)).toContain(
			"name;*Extended Buff Soldier"
		);
	});

	test("an outlive quest gets both its words", () => {
		const stored: StoredQuest = {
			description: "Outlive Opponents",
			filter: null,
		};
		expect(playerQuest("outlive", stored)).toEqual({
			description: `${OUTLIVE_TEXT} (real players)`,
			filter: playersOnly,
		});
	});

	test("any other quest, and a rule that can't be read, stays as it is", () => {
		const captures: StoredQuest = {
			description: "Capture Points",
			filter: null,
		};
		expect(playerQuest("capture_point", captures)).toBe(captures);
		const broken: StoredQuest = { description: "Kills", filter: { map: "x" } };
		expect(playerQuest("kill", broken)).toBe(broken);
	});
});
