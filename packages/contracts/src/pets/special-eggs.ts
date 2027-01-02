// Pet eggs that do not hatch at once (#5430): incubator eggs hatch after a set
// time, contract eggs when their own contract is finished on our servers. Found
// like other eggs, as an extra roll (./egg-drops). The odds are in ./egg-pools.
//
// Small on purpose, like ./eggs: every page with an item tile loads this file.
import { PET_EGG_ITEM_TYPE } from "../pets";
import type { PetRarity } from "./genes";

/** Keys never change. */
export const SPECIAL_EGG_KEYS = [
	"incubatorRare",
	"incubatorEpic",
	"incubatorLegendary",
	"contractRobot",
	"contractPocket",
] as const;
export type SpecialEggKey = (typeof SPECIAL_EGG_KEYS)[number];

/** One task of a hatch contract: a LAW module and the rule it counts by. */
export interface HatchTask {
	description: string;
	goal: number;
	/** Map rule, as on other contracts ("*mvm_*"). */
	map?: string;
	module: string;
	parameters?: string;
}

export interface HatchContract {
	description: string;
	name: string;
	tasks: readonly HatchTask[];
}

interface SpecialEggBase {
	name: string;
	/** The quality of its item. */
	rarity: PetRarity;
}

export type SpecialEgg = SpecialEggBase &
	(
		| { contract: HatchContract; kind: "contract" }
		| { hours: number; kind: "incubator" }
	);

/** How a special egg hatches, and the place it takes: one egg in each. */
export type SpecialEggKind = SpecialEgg["kind"];

export const SPECIAL_EGGS: Readonly<Record<SpecialEggKey, SpecialEgg>> = {
	contractPocket: {
		contract: {
			description: "It wants to see a real fight before it comes out.",
			name: "Pocket Protector",
			tasks: [
				{ description: "Get 60 kills", goal: 60, module: "kill" },
				{
					description: "Capture 5 control points",
					goal: 5,
					module: "capture_point",
				},
			],
		},
		kind: "contract",
		name: "Pocket Contract Egg",
		rarity: "Epic",
	},
	contractRobot: {
		contract: {
			description: "It hatches to the sound of breaking machines.",
			name: "Spare Parts",
			tasks: [
				{
					description: "Destroy 200 robots in Mann vs. Machine",
					goal: 200,
					map: "*mvm_*",
					module: "kill",
					parameters: "robot!ENEMY",
				},
				{
					description: "Deal 25,000 damage to tanks",
					goal: 25_000,
					module: "damage_tank",
				},
			],
		},
		kind: "contract",
		name: "Robot Contract Egg",
		rarity: "Epic",
	},
	incubatorEpic: {
		hours: 36,
		kind: "incubator",
		name: "Epic Incubator Egg",
		rarity: "Epic",
	},
	incubatorLegendary: {
		hours: 72,
		kind: "incubator",
		name: "Legendary Incubator Egg",
		rarity: "Legendary",
	},
	incubatorRare: {
		hours: 12,
		kind: "incubator",
		name: "Rare Incubator Egg",
		rarity: "Rare",
	},
};

const FUNCTION_PREFIX = "PetEgg_";

/** The `function` of its catalogue item. */
export const specialEggFunction = (key: SpecialEggKey): string =>
	`${FUNCTION_PREFIX}${key}`;

/** The special egg an item `function` stands for; null for every other egg. */
export function specialEggOf(
	fn: string | null | undefined
): SpecialEggKey | null {
	const text = (fn ?? "").trim();
	return (
		SPECIAL_EGG_KEYS.find((key) => specialEggFunction(key) === text) ?? null
	);
}

/** The special egg an item is; null for any other item. */
export const specialEggOfItem = (item: {
	function?: string | null;
	type?: string | null;
}): SpecialEggKey | null =>
	item.type === PET_EGG_ITEM_TYPE ? specialEggOf(item.function) : null;

/** Its picture, below the site's public folder. */
export const specialEggImage = (key: SpecialEggKey): string => {
	const file = key.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
	return `art/items/pet-egg-${file}.webp`;
};

/** When an incubator egg that is put in `at` can hatch. */
export const incubatedAt = (hours: number, at: Date): Date =>
	new Date(at.getTime() + hours * 3_600_000);

/**
 * Pets that only these eggs give, by their numbers in pets.cfg. No other egg,
 * chest, expedition or stray has them.
 */
export const SPECIAL_EGG_SPECIES_IDS = {
	incubator: [162, 163, 164, 165],
	pocket: [169, 170, 171],
	robot: [166, 167, 168],
} as const;
