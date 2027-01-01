/** The end of each stat bar (#6861): a pet can get there, and none gets past it. */
import { describe, expect, test } from "bun:test";

import { petPower } from "./battle";
import { petBattleBase } from "./battle-bases";
import { PET_STAT_BEST, type PetStats, petBestFrom } from "./battle-scale";
import { petBattleStats } from "./battle-stats";
import {
	PET_BATTLE_ROLL_MAX,
	PET_MOODS,
	PET_RARITIES,
	type PetGene,
	petMood,
} from "./genes";
import { PET_LEVEL_MAX, PET_LEVEL_XP } from "./perks";
import { PET_SPECIES } from "./species";

const BORN = new Date("2026-12-24T12:00:00.123Z");
const KEYS = ["attack", "defence", "health", "strength"] as const;

const gene = (shown: number): PetGene => ({ hidden: [shown, shown], shown });

/** A real pet of each personality, as the server counts its stats. */
const petsOf = (
	species: number,
	{ level, rarity, roll }: { level: number; rarity: number; roll: number }
): PetStats[] =>
	PET_MOODS.map((_, mood) => {
		const stats = petBattleStats({
			born: BORN,
			genes: {
				attack: gene(roll),
				defence: gene(roll),
				health: gene(roll),
				mood: gene(mood),
				strength: gene(rarity),
			},
			species,
			xp: PET_LEVEL_XP[level - 1] ?? 0,
		});
		return { ...stats, strength: petPower(stats) };
	});

const TOP = {
	level: PET_LEVEL_MAX,
	rarity: PET_RARITIES.length - 1,
	roll: PET_BATTLE_ROLL_MAX,
};
const LOWEST = { level: 1, rarity: 0, roll: 1 };

const everyPet = (limits: Parameters<typeof petsOf>[1]): PetStats[] =>
	[...PET_SPECIES.keys()].flatMap((id) => petsOf(id, limits));

describe("the best a pet can have", () => {
	test("is what the best of all real pets has", () => {
		const moods = PET_MOODS.map((_, at) => petMood({ mood: gene(at) }));
		expect(new Set(moods).size).toBe(PET_MOODS.length);
		const best = everyPet(TOP);
		for (const key of KEYS) {
			expect(Math.max(...best.map((pet) => pet[key]))).toBe(PET_STAT_BEST[key]);
		}
	});

	test("is far above the lowest pet, which still has something", () => {
		for (const pet of everyPet(LOWEST)) {
			for (const key of KEYS) {
				expect(pet[key]).toBeGreaterThan(0);
				expect(pet[key]).toBeLessThan(PET_STAT_BEST[key] / 1.5);
			}
		}
	});

	test("of one species is never past the best of all", () => {
		for (const id of PET_SPECIES.keys()) {
			const best = petBestFrom(petBattleBase(id));
			for (const key of KEYS) {
				expect(best[key]).toBe(
					Math.max(...petsOf(id, TOP).map((pet) => pet[key]))
				);
				expect(best[key]).toBeLessThanOrEqual(PET_STAT_BEST[key]);
			}
		}
	});
});
