// Test data of the consumables on /loadout (#3235) for the Web shots workflow,
// the set "consumables" of web-shots-fixtures.mjs: a made-up player has a stack
// of each live consumable, a Shiny and a named copy of the first, and one copy
// of that first stack in the slot. "refetch" first, then open "Consumable 1".

import { signedInPage } from "./web-shots-signed-in.mjs";

const CATALOG = "https://titan.tf/api/items/catalog?limit=12&type=Consumable";
const COUNTS = [456, 38, 12, 5, 1];

/** Copies of a live catalog item as the server lists them in the picker. */
const tileOf = (item, more) => ({
	...item,
	count: 1,
	favourite: false,
	function: "",
	id: `test-${item.id}`,
	itemId: item.id,
	level: null,
	limited: false,
	serial: null,
	...more,
});

async function liveTiles() {
	const answer = await fetch(CATALOG);
	if (!answer.ok) {
		throw new Error(`the live catalog answered ${answer.status}`);
	}
	const { items } = await answer.json();
	const [first] = items;
	return [
		...items.map((item, i) =>
			tileOf(item, { count: COUNTS[i % COUNTS.length] })
		),
		tileOf(first, { id: "test-shiny", level: 7, shiny: true }),
		tileOf(first, { customName: "Lucky", id: "test-named", level: 21 }),
	];
}

/** The set for one signed-in test player. */
export const consumables = (viewer) => () => {
	let tiles = null;
	const owned = () => {
		tiles ??= liveTiles();
		return tiles;
	};
	return {
		pages: [signedInPage("/loadout", "LoadoutManager")],
		reads: {
			"/api/core/viewer": () => viewer,
			"/api/inventory/loadout": async () => {
				const [first] = await owned();
				return {
					activePreset: 0,
					presets: Array.from({ length: 8 }, (_, preset) => ({
						preset,
						slots: [1, 17].map((slot, i) => ({
							category: "Consumable",
							favourite: false,
							group: "Consumables",
							// One copy of the stack, not the one its tile stands for.
							item: slot === 1 ? { ...first, level: 17, serial: 17 } : null,
							label: `Consumable ${i + 1}`,
							poolSize: null,
							random: false,
							rolled: null,
							slot,
						})),
					})),
				};
			},
			"/api/inventory/loadout/options": async () => ({ items: await owned() }),
			"/api/inventory/loadout/weapons": () => ({ copies: [], presets: [] }),
		},
		writes: [],
	};
};
