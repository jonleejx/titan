// Petdex and Weapondex are subitems of the Inventory (#6860). Two kinds of
// saved menu still know them as main items: one saved before that, and a
// visitor's, who does not see the Inventory. Pure; the menus themselves are
// config/nav-places.ts.
import type { NavLayout, NavLayoutSection } from "@hype/contracts/nav-layout";
import { sectionOf } from "@hype/contracts/nav-layout-merge";
import { arrangePlaces, placeIn, placesOf } from "@hype/contracts/nav-places";

import {
	DEX_IDS,
	INVENTORY_ID,
	NAV_RULES,
	VISITOR_RULES,
} from "@/config/nav-places";

import type { SavedNav } from "./nav-layout";

/**
 * Menus saved before this have the two as main items. Any move wrote out every
 * main item, so their being listed there says nothing by itself. In a later one
 * it is the player's choice. Close to the release: an old tab that saves after
 * it keeps the two as main items, which loses nothing.
 */
export const DEX_MOVED_AT = Date.parse("2027-01-01T15:45:00.000Z");

const MAIN = "main";
const IN_INVENTORY = placeIn(INVENTORY_ID);
const isDex = (id: string) => DEX_IDS.includes(id);
/** The pages of Petdex; Weapondex has none. */
const DEX_PAGES = new Set(
	DEX_IDS.flatMap((id) => NAV_RULES.places[placeIn(id)] ?? [])
);

const withOrder = (
	layout: NavLayout,
	id: string,
	order: string[]
): NavLayout => {
	const before = sectionOf(layout, id);
	const next: NavLayoutSection = { hidden: before?.hidden ?? [], id, order };
	return {
		...layout,
		sections: [
			...layout.sections.filter((section) => section.id !== id),
			next,
		].filter(({ hidden, order: ids }) => hidden.length + ids.length > 0),
	};
};

const orderOf = (layout: NavLayout | null, id: string) =>
	sectionOf(layout, id)?.order ?? [];

/** How many of these numbers can stay when the others move to sort them. */
function inOrder(numbers: readonly number[]): number {
	const longest: number[] = [];
	for (const [at, value] of numbers.entries()) {
		const before = longest.filter((_, i) => (numbers[i] ?? 0) < value);
		longest[at] = Math.max(0, ...before) + 1;
	}
	return Math.max(0, ...longest);
}

/**
 * Whether the player moved this main item up or down: the saved order can come
 * about without touching it only when every shortest way there leaves it.
 */
function isMoved(order: readonly string[], id: string): boolean {
	const own = VISITOR_RULES.places[MAIN] ?? [];
	const numbers = (ids: readonly string[]) =>
		ids.map((other) => own.indexOf(other)).filter((at) => at >= 0);
	const rest = order.filter((other) => other !== id);
	return inOrder(numbers(rest)) === inOrder(numbers(order));
}

/**
 * Whether Petdex and Weapondex would go missing, or take along what the player
 * put under them, once they are in the Inventory.
 */
function staysOut(layout: NavLayout, at: ReadonlyMap<string, string>): boolean {
	const held = new Set(DEX_IDS.map(placeIn));
	return (
		at.get(INVENTORY_ID) !== MAIN ||
		layout.sections.some(({ hidden }) => hidden.includes(INVENTORY_ID)) ||
		[...at].some(([id, place]) => held.has(place) && !DEX_PAGES.has(id))
	);
}

/**
 * A menu saved while Petdex and Weapondex were main items. One the player left
 * alone goes under the Inventory with the new default; one they moved, in the
 * list or to another place, stays where they put it. A hidden one stays hidden.
 */
export function bringDexAlong(layout: NavLayout): NavLayout {
	if (
		Date.parse(layout.updatedAt) >= DEX_MOVED_AT ||
		layout.sections.length === 0
	) {
		return layout;
	}
	const at = placesOf(layout, VISITOR_RULES);
	const main = DEX_IDS.filter((id) => at.get(id) === MAIN);
	const order = orderOf(layout, MAIN);
	if (staysOut(layout, at)) {
		if (main.every((id) => order.includes(id))) {
			return layout;
		}
		const all = arrangePlaces(layout, VISITOR_RULES)[MAIN]?.all ?? [];
		return withOrder(layout, MAIN, [
			...all,
			...order.filter((id) => !all.includes(id)),
		]);
	}
	const gone = main.filter((id) => order.includes(id) && !isMoved(order, id));
	return gone.length > 0
		? withOrder(
				layout,
				MAIN,
				order.filter((id) => !gone.includes(id))
			)
		: layout;
}

/** The same for what this browser kept. */
export const withDex = (saved: SavedNav | null): SavedNav | null =>
	saved && { ...saved, layout: bringDexAlong(saved.layout) };

/**
 * A player's menu as a visitor sees it: the order inside the Inventory, which
 * they do not see, says nothing about Petdex and Weapondex.
 */
export function visitorLayout(layout: NavLayout | null): NavLayout | null {
	const inside = orderOf(layout, IN_INVENTORY);
	const rest = inside.filter((id) => !(isDex(id) || DEX_PAGES.has(id)));
	return layout && rest.length < inside.length
		? withOrder(layout, IN_INVENTORY, rest)
		: layout;
}

const mainOf = (layout: NavLayout) =>
	arrangePlaces(layout, VISITOR_RULES)[MAIN]?.all.join();

/**
 * A visitor's edit of item `id`, saved so that it also fits the menu they get
 * once signed in: Petdex and Weapondex are only main items there if they moved
 * them, and the order inside the Inventory stays.
 */
export function editAsVisitor(
	layout: NavLayout | null,
	id: string,
	edit: (layout: NavLayout | null) => NavLayout | null
): NavLayout | null {
	const own = visitorLayout(layout);
	let next = edit(own);
	if (!next || next === own) {
		return layout;
	}
	for (const dex of DEX_IDS) {
		// The move wrote out every main item, these two as well.
		const without = withOrder(
			next,
			MAIN,
			orderOf(next, MAIN).filter((other) => other !== dex)
		);
		const chosen = dex === id || orderOf(layout, MAIN).includes(dex);
		if (!chosen && mainOf(without) === mainOf(next)) {
			next = without;
		}
	}
	const elsewhere = new Set(
		next.sections
			.filter((section) => section.id !== IN_INVENTORY)
			.flatMap((section) => section.order)
	);
	return own === layout
		? next
		: withOrder(
				next,
				IN_INVENTORY,
				orderOf(layout, IN_INVENTORY).filter((other) => !elsewhere.has(other))
			);
}
