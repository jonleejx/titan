// The list of the Petdex (#3608): what a card says, and the search, filters
// and order <-> the address: `/pets?q=&found=&new=1&egg=&rarity=&sort=`.
// Without the list of species: the server hands the cards to the page.
import {
	PET_EGG_KEYS,
	PET_EGG_RARITY,
	type PetEggKey,
} from "@hype/contracts/pets/eggs";
import type { PetRarity } from "@hype/contracts/pets/genes";
import { PETDEX_PATH } from "@hype/contracts/pets/picture";
import {
	SPECIAL_EGG_KEYS,
	type SpecialEggKey,
} from "@hype/contracts/pets/special-eggs";

import { listHref, type PageSearchParams, paramOf } from "@/lib/search-query";

/** An egg players find: one that hatches at once, or a special one (#5430). */
export type DexEgg = PetEggKey | SpecialEggKey;

/** Every egg the filter has, the plainest first and the special ones last. */
export const DEX_EGGS: readonly DexEgg[] = [
	...PET_EGG_KEYS,
	...SPECIAL_EGG_KEYS,
];

/** One species, as its card shows it. */
export interface DexCard {
	/** The UTC day it was added; null when no day is known yet. */
	added: string | null;
	/** The eggs players find that can give it, the plainest first. */
	eggs: DexEgg[];
	/** Pets there are; null while the count is not known. */
	exist: number | null;
	id: number;
	/** It came with the newest species. */
	isNew: boolean;
	name: string;
	/** The rarities there is a pet of, rarest last. */
	rarities: PetRarity[];
}

/** What the viewer has of a species. */
export interface DexMine {
	found: boolean;
	/** Copies in the inventory now. */
	now: number;
}

/** Every rarity, rarest last. */
export const DEX_RARITIES: readonly PetRarity[] = PET_EGG_KEYS.map(
	(key) => PET_EGG_RARITY[key]
);

export const DEX_SORTS = [
	{ label: "Number", value: "number" },
	{ label: "Newest first", value: "newest" },
	{ label: "Name", value: "name" },
	{ label: "Rarest first", value: "rarest" },
] as const;
export type DexSort = (typeof DEX_SORTS)[number]["value"];

/** Empty strings mean "any". */
export interface DexFilters {
	egg: DexEgg | "";
	found: "" | "no" | "yes";
	isNew: boolean;
	q: string;
	rarity: PetRarity | "";
	sort: DexSort;
}

export const NO_DEX_FILTERS: DexFilters = {
	egg: "",
	found: "",
	isNew: false,
	q: "",
	rarity: "",
	sort: "number",
};

/** The longest search. */
export const DEX_SEARCH_MAX = 60;

const SPACES = /\s+/g;
/** "7", "007" and "#007" ask for number 7. */
const NUMBER = /^#?0*(\d{1,6})$/;

/** The one of `known` that a param says, or "". */
const oneOf = <T extends string>(known: readonly T[], value: string): T | "" =>
	known.find((entry) => entry === value) ?? "";

/** Anything unknown in the address is as if it was not there. */
export function parseDexFilters(params: PageSearchParams): DexFilters {
	const q = paramOf(params, "q").replace(SPACES, " ").trim();
	return {
		egg: oneOf(DEX_EGGS, paramOf(params, "egg")),
		found: oneOf(["no", "yes"], paramOf(params, "found")),
		isNew: paramOf(params, "new") === "1",
		q: q.slice(0, DEX_SEARCH_MAX),
		rarity: oneOf(DEX_RARITIES, paramOf(params, "rarity")),
		sort:
			DEX_SORTS.find(({ value }) => value === paramOf(params, "sort"))?.value ??
			NO_DEX_FILTERS.sort,
	};
}

/** The Petdex with these filters; the defaults are left out. */
export const dexHref = (filters: DexFilters): string =>
	listHref(PETDEX_PATH, {
		egg: filters.egg,
		found: filters.found,
		new: filters.isNew ? "1" : "",
		q: filters.q.trim(),
		rarity: filters.rarity,
		sort: filters.sort === NO_DEX_FILTERS.sort ? "" : filters.sort,
	});

/** A search or a filter narrows the list (the order does not). */
export const isDexFiltered = (filters: DexFilters): boolean =>
	dexHref({ ...filters, sort: NO_DEX_FILTERS.sort }) !== PETDEX_PATH;

/** By a part of the name, in any case, or by the number. */
export function matchesSpecies(
	{ id, name }: Pick<DexCard, "id" | "name">,
	search: string
): boolean {
	const text = search.trim().toLowerCase();
	return (
		name.toLowerCase().includes(text) || Number(NUMBER.exec(text)?.[1]) === id
	);
}

const byNumber = (a: DexCard, b: DexCard) => a.id - b.id;

/** One without a day came after the last day there is. */
const byNewest = (a: DexCard, b: DexCard) => {
	if (a.added === b.added) {
		return b.id - a.id;
	}
	if (a.added === null || b.added === null) {
		return a.added === null ? -1 : 1;
	}
	return a.added < b.added ? 1 : -1;
};

const ORDER: Record<DexSort, (a: DexCard, b: DexCard) => number> = {
	name: (a, b) => a.name.localeCompare(b.name, "en"),
	newest: byNewest,
	number: byNumber,
	rarest: (a, b) => (a.exist ?? 0) - (b.exist ?? 0) || byNumber(a, b),
};

/** Every count is known, or none is (dex-cards.ts). */
const countsKnown = (cards: readonly DexCard[]): boolean =>
	cards.every(({ exist }) => exist !== null);

/** Why a choice that needs the counts does nothing now; null when it works. */
export const countsNote = (
	cards: readonly DexCard[],
	{ rarity, sort }: Pick<DexFilters, "rarity" | "sort">
): string | null =>
	(rarity || sort === "rarest") && !countsKnown(cards)
		? "The pet counts are not available right now, so the list can't be narrowed by rarity or sorted by rarest."
		: null;

/**
 * The cards to show, in order. `mine` is by species number; without it (signed
 * out, or not read yet) nothing is known to be found, so that filter is off.
 * The rarity filter is off the same way while the counts are not known.
 */
export function dexCardsFor(
	cards: readonly DexCard[],
	{ egg, found, isNew, q, rarity, sort }: DexFilters,
	mine: ReadonlyMap<number, DexMine> | null
): DexCard[] {
	const wanted = (card: DexCard) =>
		(!isNew || card.isNew) &&
		(!egg || card.eggs.includes(egg)) &&
		(!rarity || card.exist === null || card.rarities.includes(rarity)) &&
		(!(found && mine) ||
			Boolean(mine.get(card.id)?.found) === (found === "yes")) &&
		matchesSpecies(card, q);
	return cards.filter(wanted).sort(ORDER[sort]);
}
