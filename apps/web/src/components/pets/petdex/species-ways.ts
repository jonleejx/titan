// Every way to get a pet of one species (#3608), as lines of "How to get it".
// Server only: it reads the list of species.
import type { CatalogWay } from "@hype/contracts/item-catalog-schemas";
import {
	PET_EGG_POOLS,
	SHOP_EGG_POOL,
	SPECIAL_EGG_POOLS,
} from "@hype/contracts/pets/egg-pools";
import { petEggName } from "@hype/contracts/pets/eggs";
import {
	SPECIAL_EGGS,
	type SpecialEgg,
} from "@hype/contracts/pets/special-eggs";
import {
	isSpecialSpecies,
	type PetSpecies,
} from "@hype/contracts/pets/species";

import { eggsOf, specialEggsOf } from "./dex-cards";

/** The page of every egg, by its name. */
const eggHref = (name: string) => `/items?q=${encodeURIComponent(name)}`;

const way = (
	line: Pick<CatalogWay, "detail" | "href" | "label" | "source"> &
		Partial<CatalogWay>
): CatalogWay => ({ chance: null, price: null, state: "now", ...line });

/** An egg gives each of its species with the same chance. */
const chanceIn = ({ species }: { species: readonly PetSpecies[] }) =>
	100 / species.length;

/** Where a special egg comes from, and how it hatches. */
const specialDetail = (egg: SpecialEgg): string =>
	egg.kind === "contract"
		? `Found while playing. Hatches when you finish its contract, ${egg.contract.name}`
		: `Found while playing. Hatches after ${egg.hours} hours in your incubator`;

/** The shop's egg and strays: no species of a special egg has them (#5430). */
const commonWays = (): CatalogWay[] => [
	way({
		chance: chanceIn(SHOP_EGG_POOL),
		detail: "Shop, or every 31 days with Titan+",
		href: "/shop?q=Pet+Egg",
		label: "Pet Egg",
		source: "shop",
	}),
	way({
		detail: "Feed one that turns up on a game server",
		href: "/docs/economy/pets#stray-pets",
		label: "Stray pet",
		source: "drop",
	}),
];

/** The eggs that can give it, the plainest first, the shop's, and breeding. */
export const speciesWays = (species: PetSpecies): CatalogWay[] => [
	...eggsOf(species).map((key) => {
		const label = petEggName(key);
		return way({
			chance: chanceIn(PET_EGG_POOLS[key]),
			detail: "Found while playing",
			href: eggHref(label),
			label,
			source: "drop",
		});
	}),
	...specialEggsOf(species).map((key) => {
		const egg = SPECIAL_EGGS[key];
		return way({
			chance: chanceIn(SPECIAL_EGG_POOLS[key]),
			detail: specialDetail(egg),
			href: eggHref(egg.name),
			label: egg.name,
			source: "drop",
		});
	}),
	...(isSpecialSpecies(species.id) ? [] : commonWays()),
	way({
		detail: "The young of two pets, when one of them is this species",
		href: "/pets/breeding",
		label: "Pet breeding",
		source: "reward",
	}),
];
