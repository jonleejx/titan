// The most a pet can have of each battle stat (#6861): what the end of its bar
// means, the same on every page. Worked out from the real limits, so a new
// species, level or personality moves it by itself.
//
// Pure data and functions, no zod and no list of species: web and native import
// this file.
import { petPower } from "./battle";
import { PET_BATTLE_BASES, type PetBattleStats } from "./battle-bases";
import {
	PET_BATTLE_MOODS,
	PET_BATTLE_ROLL_MAX,
	PET_LEVEL_MAX,
	PET_RARITIES,
	petBattleFrom,
} from "./battle-formula";
import type { PetMood } from "./genes";

/** The three stats, and Strength: the three together. */
export interface PetStats extends PetBattleStats {
	strength: number;
}

const MOODS = Object.keys(PET_BATTLE_MOODS) as PetMood[];

const BEST_ROLLS: PetBattleStats = {
	attack: PET_BATTLE_ROLL_MAX,
	defence: PET_BATTLE_ROLL_MAX,
	health: PET_BATTLE_ROLL_MAX,
};

/** The highest of each stat among these. */
const highest = (all: readonly PetStats[]): PetStats => ({
	attack: Math.max(...all.map(({ attack }) => attack)),
	defence: Math.max(...all.map(({ defence }) => defence)),
	health: Math.max(...all.map(({ health }) => health)),
	strength: Math.max(...all.map(({ strength }) => strength)),
});

/**
 * The most a pet with this start can have of each: the top level and rarity,
 * the highest rolls, and for each stat the personality that is best for it. So
 * one pet never has all of them, but each one alone can be reached.
 */
export const petBestFrom = (base: PetBattleStats): PetStats =>
	highest(
		MOODS.map((mood) => {
			const stats = petBattleFrom({
				base,
				level: PET_LEVEL_MAX,
				mood,
				rarity: PET_RARITIES.length - 1,
				rolls: BEST_ROLLS,
			});
			return { ...stats, strength: petPower(stats) };
		})
	);

/** The most any pet can have of each: the end of every bar. */
export const PET_STAT_BEST: PetStats = highest(
	[...PET_BATTLE_BASES.values()].map(petBestFrom)
);
