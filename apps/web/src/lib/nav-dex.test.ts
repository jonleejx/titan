/// <reference types="bun" />
// Petdex and Weapondex went from the main list into the Inventory (#6860):
// menus saved before that, and the menu of a visitor, who has no Inventory.
import { describe, expect, test } from "bun:test";
import type { NavLayout } from "@hype/contracts/nav-layout";
import {
	arrangePlaces,
	hideInPlace,
	isDefaultPlaces,
	movePlace,
	type PlaceRules,
	placeIn,
} from "@hype/contracts/nav-places";

import {
	NAV_ENTRIES,
	NAV_RULES,
	NAV_SUBMENUS,
	VISITOR_RULES,
} from "@/config/nav-places";

import {
	bringDexAlong,
	DEX_MOVED_AT,
	editAsVisitor,
	visitorLayout,
	withDex,
} from "./nav-dex";
import { emptyLayout, parseNav, serializeNav } from "./nav-layout";

const INSIDE = placeIn("inventory");
const PETS = placeIn("pets");
const BEFORE = new Date("2026-12-28T10:00:00.000Z");
const AFTER = new Date(DEX_MOVED_AT + 60_000);

type Layout = NavLayout | null;
type Edit = (layout: Layout) => Layout;

const move =
	(rules: PlaceRules, now: Date) =>
	(id: string, place: string, after: string | null): Edit =>
	(layout) =>
		movePlace(layout, rules, { after, id, now, place });
/** An edit of the menu as it was: both were main items, as a visitor's are. */
const was = move(VISITOR_RULES, BEFORE);
const hid =
	(id: string): Edit =>
	(layout) =>
		hideInPlace(layout, VISITOR_RULES, { hidden: true, id, now: BEFORE });

/** What the site saved before, after these edits. */
const saved = (...edits: Edit[]): NavLayout => {
	const layout = edits.reduce<Layout>((at, edit) => edit(at), null);
	if (!layout) {
		throw new Error("nothing was changed");
	}
	return layout;
};
const all = (layout: Layout, place: string, rules = NAV_RULES) =>
	arrangePlaces(layout, rules)[place]?.all ?? [];
const hidden = (layout: Layout) =>
	Object.values(arrangePlaces(layout, NAV_RULES)).flatMap((at) => at.hidden);
const MAIN = NAV_RULES.places.main ?? [];

/** Every kind of menu a player could have saved. */
const OLD: Record<string, NavLayout> = {
	"a menu of the time before the two": {
		sections: [{ hidden: ["sfm"], id: "main", order: ["shop", "forum"] }],
		updatedAt: "2026-11-01T00:00:00.000Z",
		version: 1,
	},
	"a page of Petdex as a main item": saved(
		was("pets.stadiums", "main", "forum")
	),
	"another row moved": saved(was("guilds", "main", null)),
	"another row under Petdex": saved(was("guilds", PETS, null)),
	"both hidden": saved(hid("pets"), hid("weapons")),
	"both moved up": saved(
		was("weapons", "main", null),
		was("pets", "main", null)
	),
	"Inventory hidden": saved(hid("inventory")),
	"Inventory in the account menu": saved(was("inventory", "menu", null)),
	"Inventory moved up": saved(was("inventory", "main", null)),
	"Inventory's subitems moved": saved(was("bank.tickets", INSIDE, null)),
	"Petdex hidden": saved(hid("pets")),
	"Petdex in the account menu": saved(was("pets", "menu", null)),
	"Petdex moved up": saved(was("pets", "main", "forum")),
	"Petdex under Inventory": saved(was("pets", INSIDE, "bank.tickets")),
	"Petdex under the Shop": saved(was("pets", placeIn("shop"), null)),
	"Petdex's pages moved": saved(was("leaderboards.pets", PETS, null)),
	"Weapondex hidden, another row moved": saved(
		hid("weapons"),
		was("shop", "main", null)
	),
};
const brought = (name: string) => bringDexAlong(OLD[name] as NavLayout);

describe("a menu saved before Petdex and Weapondex were in the Inventory", () => {
	test("keeps every item, once", () => {
		const items = [
			...NAV_ENTRIES.keys(),
			...NAV_SUBMENUS.map((menu) => menu.id),
		].sort();
		for (const [name, layout] of Object.entries(OLD)) {
			const places = arrangePlaces(bringDexAlong(layout), NAV_RULES);
			const listed = Object.values(places).flatMap((place) => place.all);
			expect([name, listed.sort()]).toEqual([name, items]);
		}
	});

	test("keeps what was hidden, and hides nothing else", () => {
		const marks = (layout: NavLayout) =>
			Object.values(arrangePlaces(layout, VISITOR_RULES))
				.flatMap((place) => place.hidden)
				.sort();
		for (const [name, layout] of Object.entries(OLD)) {
			expect([name, hidden(bringDexAlong(layout)).sort()]).toEqual([
				name,
				marks(layout),
			]);
		}
	});

	test("keeps its time, so the account's copy and this one stay the same", () => {
		for (const layout of Object.values(OLD)) {
			const next = bringDexAlong(layout);
			expect(next.updatedAt).toBe(layout.updatedAt);
			expect(bringDexAlong(next)).toEqual(next);
		}
	});

	test("both go under the Inventory when the player left them alone", () => {
		for (const name of [
			"a menu of the time before the two",
			"another row moved",
			"a page of Petdex as a main item",
			"Inventory moved up",
			"Petdex's pages moved",
		]) {
			const main = all(brought(name), "main");
			expect([name, main.includes("pets")]).toEqual([name, false]);
			expect([name, main.includes("weapons")]).toEqual([name, false]);
			expect([name, all(brought(name), INSIDE)[0]]).toEqual([name, "pets"]);
		}
		expect(all(brought("another row moved"), "main")).toEqual([
			"guilds",
			...MAIN.filter((id) => id !== "guilds"),
		]);
		expect(all(brought("a page of Petdex as a main item"), "main")).toContain(
			"pets.stadiums"
		);
		expect(all(brought("Petdex's pages moved"), INSIDE).slice(0, 2)).toEqual([
			"pets",
			"leaderboards.pets",
		]);
		// They come first there, also in an Inventory the player arranged.
		const arranged = all(brought("Inventory's subitems moved"), INSIDE);
		expect(arranged.indexOf("weapons")).toBeLessThan(
			arranged.indexOf("bank.tickets")
		);
	});

	test("one the player moved stays there, the other goes along", () => {
		const up = brought("Petdex moved up");
		expect(all(up, "main").slice(0, 2)).toEqual(["forum", "pets"]);
		expect(all(up, PETS)).toEqual([...(NAV_RULES.places[PETS] ?? [])]);
		expect(all(up, INSIDE)[0]).toBe("weapons");
		expect(all(brought("both moved up"), "main").slice(0, 2)).toEqual([
			"pets",
			"weapons",
		]);
		expect(all(brought("Petdex in the account menu"), "menu")[0]).toBe("pets");
		expect(all(brought("Petdex under the Shop"), placeIn("shop"))[0]).toBe(
			"pets"
		);
		const inside = all(brought("Petdex under Inventory"), INSIDE);
		expect(inside[inside.indexOf("bank.tickets") + 1]).toBe("pets");
	});

	test("a hidden one is hidden under the Inventory", () => {
		for (const [name, ids] of [
			["Petdex hidden", ["pets"]],
			["Weapondex hidden, another row moved", ["weapons"]],
			["both hidden", ["pets", "weapons"]],
		] as const) {
			const place = arrangePlaces(brought(name), NAV_RULES)[INSIDE];
			expect([name, place?.hidden]).toEqual([name, [...ids]]);
		}
	});

	test("both stay main items when the Inventory would take them away", () => {
		for (const name of [
			"Inventory hidden",
			"Inventory in the account menu",
			"another row under Petdex",
		]) {
			const shown = arrangePlaces(brought(name), NAV_RULES).main?.shown ?? [];
			expect([name, shown.includes("pets")]).toEqual([name, true]);
			expect([name, shown.includes("weapons")]).toEqual([name, true]);
		}
		expect(all(brought("another row under Petdex"), PETS)).toContain("guilds");
	});

	test("comes the same way out of this browser's cookie", () => {
		for (const layout of Object.values(OLD)) {
			const cookie = serializeNav({ layout, owner: "u1" });
			const taken = withDex(parseNav(cookie));
			expect(taken?.owner).toBe("u1");
			expect(arrangePlaces(taken?.layout, NAV_RULES)).toEqual(
				arrangePlaces(bringDexAlong(layout), NAV_RULES)
			);
		}
		expect(withDex(null)).toBeNull();
	});
});

describe("a menu saved since", () => {
	const since = move(NAV_RULES, AFTER);

	test("Petdex as a main item is the player's choice, wherever it is", () => {
		const layout = saved(since("pets", "main", "inventory"));
		expect(bringDexAlong(layout)).toBe(layout);
		expect(all(layout, "main")).toContain("pets");
		expect(all(layout, INSIDE)[0]).toBe("weapons");
	});

	test("a reset is the new default, also one from before", () => {
		for (const at of [BEFORE, AFTER]) {
			const layout = bringDexAlong(emptyLayout(at));
			expect(isDefaultPlaces(layout, NAV_RULES)).toBe(true);
		}
	});
});

describe("a visitor's menu", () => {
	/** A visitor moves `id` to the top of the sidebar. */
	const visits = (layout: Layout, id: string) =>
		editAsVisitor(layout, id, move(VISITOR_RULES, AFTER)(id, "main", null));
	const sees = (layout: Layout) =>
		arrangePlaces(visitorLayout(layout), VISITOR_RULES);

	test("has both as main items, with the pages of Petdex", () => {
		const { main, [PETS]: pets } = sees(null);
		const at = main?.all.indexOf("inventory") ?? -1;
		expect(main?.all.slice(at + 1, at + 3)).toEqual(["pets", "weapons"]);
		expect(pets?.all).toEqual([...(NAV_RULES.places[PETS] ?? [])]);
	});

	test("looks as it did, from a menu saved before", () => {
		for (const name of [
			"another row moved",
			"both hidden",
			"both moved up",
			"Inventory hidden",
			"Petdex hidden",
			"Petdex in the account menu",
			"Weapondex hidden, another row moved",
		]) {
			expect([name, sees(brought(name)).main]).toEqual([
				name,
				arrangePlaces(OLD[name], VISITOR_RULES).main,
			]);
		}
	});

	test("a move of another row does not make them main items after sign-in", () => {
		const layout = visits(null, "shop");
		expect(all(layout, "main")).toEqual([
			"shop",
			...MAIN.filter((id) => id !== "shop"),
		]);
		expect(all(layout, INSIDE)).toEqual(all(null, INSIDE));
		expect(sees(layout).main?.all).toEqual(
			all(
				move(VISITOR_RULES, AFTER)("shop", "main", null)(null),
				"main",
				VISITOR_RULES
			)
		);
	});

	test("a move of Petdex stays after sign-in", () => {
		expect(all(visits(null, "pets"), "main")[0]).toBe("pets");
	});

	test("a hidden one stays hidden after sign-in", () => {
		const layout = editAsVisitor(null, "weapons", (own) =>
			hideInPlace(own, VISITOR_RULES, {
				hidden: true,
				id: "weapons",
				now: AFTER,
			})
		);
		expect(sees(layout).main?.hidden).toEqual(["weapons"]);
		expect(hidden(layout)).toEqual(["weapons"]);
	});

	test("leaves the order inside the Inventory as the player set it", () => {
		const own = saved(move(NAV_RULES, AFTER)("weapons", INSIDE, null));
		expect(all(own, INSIDE).slice(0, 2)).toEqual(["weapons", "pets"]);
		expect(all(visits(own, "shop"), INSIDE)).toEqual(all(own, INSIDE));
		// An edit that changes nothing keeps the very same layout.
		expect(editAsVisitor(own, "shop", (layout) => layout)).toBe(own);
	});
});
