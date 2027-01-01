// Attack, Defence and Health of a pet (#3611). Only pets fight pets: none of
// this ever changes the damage, health or speed of a player (#1608).
//
// Pure data and functions, no zod: web and native import this file.
import type { PetCopy } from "../pets";
import { type PetBattleStats, petBattleBase } from "./battle-bases";
import {
	PET_BATTLE_ROLL_MAX,
	PET_RARITIES,
	petBattleFrom,
} from "./battle-formula";
import { type PetGenes, petMood, petRarity } from "./genes";
import { petLevel } from "./perks";

export {
	PET_BATTLE_LEVEL_PCT,
	PET_BATTLE_MOODS,
	PET_BATTLE_RARITY_PCT,
} from "./battle-formula";

/** The genes with a roll of 1 to PET_BATTLE_ROLL_MAX, in this order for good. */
export const PET_BATTLE_GENES = ["attack", "defence", "health"] as const;

/** A roll that follows from the moment a pet hatched, so it never changes. */
const rollFrom = (born: number, at: number): number =>
	((((born % 1_000_003) * (at * 7919 + 104_729)) % 99_991) %
		PET_BATTLE_ROLL_MAX) +
	1;

/**
 * The genes with a roll for each stat. A pet from before battles has none
 * stored: it has the one that follows from the moment it hatched.
 */
export function withBattleGenes({
	born,
	genes,
}: Pick<PetCopy, "born" | "genes">): PetGenes {
	const hatched = new Date(born).getTime();
	const filled: PetGenes = { ...genes };
	for (const [at, key] of PET_BATTLE_GENES.entries()) {
		const roll = rollFrom(hatched, at);
		const { hidden = [0, 0], shown = 0 } = genes[key] ?? {};
		filled[key] = {
			hidden: [hidden[0] || roll, hidden[1] || roll],
			shown: shown || roll,
		};
	}
	return filled;
}

/** What a pet fights with, at the level it has now. */
export function petBattleStats(
	pet: Pick<PetCopy, "born" | "genes" | "species"> & { xp?: number | null }
): PetBattleStats {
	const genes = withBattleGenes(pet);
	const rollOf = (key: keyof PetBattleStats): number => genes[key]?.shown ?? 0;
	return petBattleFrom({
		base: petBattleBase(pet.species),
		level: petLevel(pet.xp ?? 0),
		mood: petMood(genes),
		rarity: PET_RARITIES.indexOf(petRarity(genes)),
		rolls: {
			attack: rollOf("attack"),
			defence: rollOf("defence"),
			health: rollOf("health"),
		},
	});
}
