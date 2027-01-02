// Pet eggs found while playing (#2001): how often each way of playing gives
// one, and which. The game server rolls on these numbers, and the catalogue
// and the docs are written from them.
import { PET_EGG_KEYS, type PetEggKey } from "./eggs";
import type { SpecialEggKey } from "./special-eggs";

/** Eggs one player can find in a UTC day, from all sources together. */
export const PET_EGGS_PER_DAY = 3;

/** Minutes of active play for one chance; AFK time never counts. */
export const EGG_PLAY_MINUTES = 10;

export const EGG_SOURCES = [
	"play",
	"container",
	"mission",
	"specialRobot",
	"legendRobot",
	"legendDefeat",
] as const;
export type EggSource = (typeof EGG_SOURCES)[number];

export interface EggDrop {
	/** An egg one time in this many. */
	oneIn: number;
	/** Which egg it is, out of 1000. Harder things give rarer eggs. */
	weights: Readonly<Record<PetEggKey, number>>;
}

export const EGG_DROPS: Readonly<Record<EggSource, EggDrop>> = {
	container: {
		oneIn: 100,
		weights: {
			common: 550,
			epic: 36,
			legendary: 8,
			mythic: 1,
			rare: 115,
			uncommon: 290,
		},
	},
	legendDefeat: {
		oneIn: 10,
		weights: {
			common: 0,
			epic: 300,
			legendary: 120,
			mythic: 30,
			rare: 350,
			uncommon: 200,
		},
	},
	legendRobot: {
		oneIn: 25,
		weights: {
			common: 200,
			epic: 160,
			legendary: 48,
			mythic: 12,
			rare: 280,
			uncommon: 300,
		},
	},
	mission: {
		oneIn: 20,
		weights: {
			common: 400,
			epic: 75,
			legendary: 20,
			mythic: 5,
			rare: 190,
			uncommon: 310,
		},
	},
	play: {
		oneIn: 50,
		weights: {
			common: 620,
			epic: 28,
			legendary: 6,
			mythic: 1,
			rare: 95,
			uncommon: 250,
		},
	},
	specialRobot: {
		oneIn: 100,
		weights: {
			common: 350,
			epic: 90,
			legendary: 24,
			mythic: 6,
			rare: 210,
			uncommon: 320,
		},
	},
};

/** Special eggs (#5430) one player can find in a UTC day, apart from the others. */
export const SPECIAL_EGGS_PER_DAY = 1;

/** A special egg comes this much less often than another egg, by a roll of its own. */
export const SPECIAL_EGG_RARER = 10;

/** Which special egg it is, out of 1000. Robots give Robot Contract Eggs most often. */
export const SPECIAL_EGG_WEIGHTS: Readonly<
	Record<EggSource, Readonly<Record<SpecialEggKey, number>>>
> = {
	container: {
		contractPocket: 300,
		contractRobot: 100,
		incubatorEpic: 170,
		incubatorLegendary: 30,
		incubatorRare: 400,
	},
	legendDefeat: {
		contractPocket: 150,
		contractRobot: 250,
		incubatorEpic: 300,
		incubatorLegendary: 200,
		incubatorRare: 100,
	},
	legendRobot: {
		contractPocket: 50,
		contractRobot: 500,
		incubatorEpic: 200,
		incubatorLegendary: 100,
		incubatorRare: 150,
	},
	mission: {
		contractPocket: 50,
		contractRobot: 500,
		incubatorEpic: 150,
		incubatorLegendary: 50,
		incubatorRare: 250,
	},
	play: {
		contractPocket: 300,
		contractRobot: 100,
		incubatorEpic: 170,
		incubatorLegendary: 30,
		incubatorRare: 400,
	},
	specialRobot: {
		contractPocket: 50,
		contractRobot: 500,
		incubatorEpic: 150,
		incubatorLegendary: 50,
		incubatorRare: 250,
	},
};

/** This special egg drops from `source` one time in this many. */
export const specialEggOneIn = (
	source: EggSource,
	key: SpecialEggKey
): number =>
	Math.round(
		(EGG_DROPS[source].oneIn * SPECIAL_EGG_RARER * 1000) /
			SPECIAL_EGG_WEIGHTS[source][key]
	);

/** The sources in plain words: a title, and when the chance comes. */
export const EGG_SOURCE_WORDS: Readonly<
	Record<EggSource, { title: string; when: string }>
> = {
	container: {
		title: "Trash bags and cardboard boxes",
		when: "for each one searched",
	},
	legendDefeat: {
		title: "Defeated Legends",
		when: "for everyone who gets loot for the defeat",
	},
	legendRobot: {
		title: "Destroyed Legend robots",
		when: "for everyone who gets loot from the robot",
	},
	mission: {
		title: "Finished MvM and Machine Attacks missions",
		when: "with the bonus XP",
	},
	play: {
		title: "Found while playing",
		when: `every ${EGG_PLAY_MINUTES} minutes on a team, never while AFK`,
	},
	specialRobot: {
		title: "Weapons of giant robots",
		when: "for each one picked up",
	},
};

/** This egg drops from `source` one time in this many; null: never. */
export function eggOneIn(source: EggSource, key: PetEggKey): number | null {
	const { oneIn, weights } = EGG_DROPS[source];
	const weight = weights[key];
	return weight > 0 ? Math.round((oneIn * 1000) / weight) : null;
}

/** Eggs in all of `moments`, before the daily limit: for sizing and tests. */
export const expectedEggs = (
	moments: Readonly<Partial<Record<EggSource, number>>>
): number =>
	EGG_SOURCES.reduce(
		(sum, source) => sum + (moments[source] ?? 0) / EGG_DROPS[source].oneIn,
		0
	);

/** The eggs `source` can give, the plainest first. */
export const eggsOf = (source: EggSource): PetEggKey[] =>
	PET_EGG_KEYS.filter((key) => EGG_DROPS[source].weights[key] > 0);
