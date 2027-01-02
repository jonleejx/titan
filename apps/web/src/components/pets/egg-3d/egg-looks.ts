// The look of each pet egg (#1608, #2001). The 3D egg in the item window and
// the item's picture (scripts/item-art/pet-egg-scene.js) are drawn from the
// same numbers, so they are the same egg.
import type { PetEggKey } from "@hype/contracts/pets/eggs";
import type { SpecialEggKey } from "@hype/contracts/pets/special-eggs";

/** What is painted round the paw, on top of the speckles. */
export type EggPattern =
	| "bands"
	| "bolts"
	| "clock"
	| "dots"
	| "none"
	| "stars"
	| "stitches"
	| "zigzag";

export interface EggLook {
	/** Bare metal shows in the paint: 0 for a plain shell. */
	metalness: number;
	pattern: EggPattern;
	/** Colour of the pattern. */
	patternColour: string;
	paw: string;
	shell: string;
	/** Colour of the speckles, as "r, g, b". */
	speckle: string;
}

/** The egg the shop sells: cream, with a brown paw. */
export const SHOP_EGG_LOOK: EggLook = {
	metalness: 0,
	pattern: "none",
	patternColour: "#8a4a32",
	paw: "#8a4a32",
	shell: "#f2dcb0",
	speckle: "150, 104, 66",
};

/**
 * One colour and one pattern each, so the kinds can be told apart without
 * their colour too.
 */
export const EGG_LOOKS: Readonly<Record<PetEggKey, EggLook>> = {
	common: {
		metalness: 0,
		pattern: "none",
		patternColour: "#5d5a56",
		paw: "#5d5a56",
		shell: "#c9c5bd",
		speckle: "104, 98, 90",
	},
	epic: {
		metalness: 0,
		pattern: "stars",
		patternColour: "#a53fd0",
		paw: "#6d0f94",
		shell: "#dcb2ee",
		speckle: "120, 40, 150",
	},
	legendary: {
		metalness: 0.2,
		pattern: "zigzag",
		patternColour: "#b4381f",
		paw: "#7c2413",
		shell: "#efb443",
		speckle: "150, 82, 18",
	},
	mythic: {
		metalness: 0.35,
		pattern: "stars",
		patternColour: "#ffd700",
		paw: "#ffd700",
		shell: "#2a2350",
		speckle: "255, 225, 120",
	},
	rare: {
		metalness: 0,
		pattern: "bands",
		patternColour: "#3b94bf",
		paw: "#0d5677",
		shell: "#a9d5ea",
		speckle: "30, 100, 140",
	},
	uncommon: {
		metalness: 0,
		pattern: "dots",
		patternColour: "#5f9f4d",
		paw: "#2f6a2a",
		shell: "#c3dfa8",
		speckle: "70, 120, 50",
	},
};

/**
 * The eggs that wait (#5430). An incubator egg has the marks of a clock round
 * its paw, in the colour of its rarity; a contract egg shows what is in it:
 * bolted steel plates for a robot, a stitched pocket for a pocket pet.
 */
export const SPECIAL_EGG_LOOKS: Readonly<Record<SpecialEggKey, EggLook>> = {
	contractPocket: {
		metalness: 0,
		pattern: "stitches",
		patternColour: "#f0c98a",
		paw: "#f5e3bf",
		shell: "#4a6a94",
		speckle: "32, 50, 78",
	},
	contractRobot: {
		metalness: 0.45,
		pattern: "bolts",
		patternColour: "#4d565e",
		paw: "#d9641c",
		shell: "#aab4bb",
		speckle: "70, 80, 88",
	},
	incubatorEpic: {
		metalness: 0,
		pattern: "clock",
		patternColour: "#8c2bb8",
		paw: "#6d0f94",
		shell: "#f0dff5",
		speckle: "150, 80, 180",
	},
	incubatorLegendary: {
		metalness: 0.1,
		pattern: "clock",
		patternColour: "#c9781a",
		paw: "#8a3a12",
		shell: "#fbe6b4",
		speckle: "190, 120, 40",
	},
	incubatorRare: {
		metalness: 0,
		pattern: "clock",
		patternColour: "#1f7fae",
		paw: "#0d5677",
		shell: "#dceef5",
		speckle: "70, 140, 175",
	},
};

const ALL_LOOKS: Readonly<Record<PetEggKey | SpecialEggKey, EggLook>> = {
	...EGG_LOOKS,
	...SPECIAL_EGG_LOOKS,
};

export const eggLook = (key: PetEggKey | SpecialEggKey | null): EggLook =>
	key ? ALL_LOOKS[key] : SHOP_EGG_LOOK;
