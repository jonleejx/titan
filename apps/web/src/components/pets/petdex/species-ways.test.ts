/// <reference types="bun" />
// How to get each species (#3608): the eggs of the pools, the shop's egg and
// breeding, with chances that add up over an egg.
import { expect, test } from "bun:test";
import { PET_EGG_KEYS, petEggName } from "@hype/contracts/pets/eggs";
import {
	SPECIAL_EGG_KEYS,
	SPECIAL_EGGS,
} from "@hype/contracts/pets/special-eggs";
import {
	COMMON_SPECIES,
	EGG_SPECIES,
	isSpecialSpecies,
} from "@hype/contracts/pets/species";

import { speciesWays } from "./species-ways";

const EVERY_WAY = EGG_SPECIES.map(speciesWays);
const SPECIAL_NAMES = SPECIAL_EGG_KEYS.map((key) => SPECIAL_EGGS[key].name);

test("every common species comes from the shop's egg, a found one and breeding", () => {
	for (const species of COMMON_SPECIES) {
		const labels = speciesWays(species).map(({ label }) => label);
		expect(labels).toContain("Pet Egg");
		expect(labels).toContain("Stray pet");
		expect(labels).toContain("Pet breeding");
		expect(labels.length).toBeGreaterThanOrEqual(4);
		expect(new Set(labels).size).toBe(labels.length);
		expect(labels.some((label) => SPECIAL_NAMES.includes(label))).toBe(false);
	}
});

test("a species of the special eggs has only those and breeding (#5430)", () => {
	const special = EGG_SPECIES.filter(({ id }) => isSpecialSpecies(id));
	expect(special).not.toBeEmpty();
	for (const species of special) {
		const labels = speciesWays(species).map(({ label }) => label);
		expect(labels.at(-1)).toBe("Pet breeding");
		const eggs = labels.slice(0, -1);
		expect(eggs).not.toBeEmpty();
		for (const egg of eggs) {
			expect(SPECIAL_NAMES).toContain(egg);
		}
	}
});

test("a special egg says how it hatches (#5430)", () => {
	const details = new Map(
		EVERY_WAY.flat().map(({ detail, label }) => [label, detail])
	);
	expect(details.get("Rare Incubator Egg")).toEndWith(
		"Hatches after 12 hours in your incubator"
	);
	expect(details.get("Robot Contract Egg")).toEndWith(
		"Hatches when you finish its contract, Spare Parts"
	);
});

test("the chances of one egg add up to 100%", () => {
	for (const egg of [
		"Pet Egg",
		...PET_EGG_KEYS.map(petEggName),
		...SPECIAL_NAMES,
	]) {
		const sum = EVERY_WAY.flat()
			.filter(({ label }) => label === egg)
			.reduce((total, { chance }) => total + (chance ?? 0), 0);
		expect(sum).toBeCloseTo(100, 6);
	}
});
