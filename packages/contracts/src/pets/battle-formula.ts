// What a pet's Attack, Defence and Health are worked out from (#3611): the
// limits of a roll, the levels and the rarities, and the one formula.
//
// Apart from ./genes, ./perks and ./battle-stats, which pass it on, because the
// bars of these stats (./battle-scale) are on pages that do not load the list of
// species.
import type { PetBattleStats } from "./battle-bases";
import type { PetMood } from "./genes";

/** The rarities a pet can have, by its strength gene (0 to 5). */
export const PET_RARITIES = [
	"Common",
	"Uncommon",
	"Rare",
	"Epic",
	"Legendary",
	"Mythic",
] as const;

/** XP a pet needs for level 1, 2, ... 10. One point is one minute it is worn in play. */
export const PET_LEVEL_XP = [
	0, 60, 180, 360, 600, 900, 1300, 1800, 2400, 3000,
] as const;
export const PET_LEVEL_MAX = PET_LEVEL_XP.length;

/** The highest roll of a battle stat; the lowest is 1. */
export const PET_BATTLE_ROLL_MAX = 15;

/** Percent more of all three with each level after the first. */
export const PET_BATTLE_LEVEL_PCT = 5;

/** Percent more of all three with each step of rarity above Common. */
export const PET_BATTLE_RARITY_PCT = 2;

/** Percent more by personality: one stat by ten or two by five. */
export const PET_BATTLE_MOODS: Readonly<
	Record<PetMood, Readonly<Partial<PetBattleStats>>>
> = {
	brave: { attack: 10 },
	calm: { defence: 10 },
	curious: { attack: 5, defence: 5 },
	lazy: { health: 10 },
	playful: { attack: 5, health: 5 },
	shy: { defence: 5, health: 5 },
};

/** The three stats of a pet with these numbers. */
export function petBattleFrom({
	base,
	level,
	mood,
	rarity,
	rolls,
}: {
	/** What its species starts with. */
	base: PetBattleStats;
	/** 1 to PET_LEVEL_MAX. */
	level: number;
	mood: PetMood;
	/** Its place in PET_RARITIES. */
	rarity: number;
	/** 1 to PET_BATTLE_ROLL_MAX each. */
	rolls: PetBattleStats;
}): PetBattleStats {
	const grown =
		(100 + (level - 1) * PET_BATTLE_LEVEL_PCT) *
		(100 + rarity * PET_BATTLE_RARITY_PCT);
	const bonus = PET_BATTLE_MOODS[mood];
	const stat = (key: keyof PetBattleStats): number =>
		Math.round(
			((base[key] + rolls[key]) * grown * (100 + (bonus[key] ?? 0))) / 1_000_000
		);
	return {
		attack: stat("attack"),
		defence: stat("defence"),
		health: stat("health"),
	};
}
