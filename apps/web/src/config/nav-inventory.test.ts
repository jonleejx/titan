import { describe, expect, test } from "bun:test";
import { headsOf, placeIn } from "@hype/contracts/nav-places";

import { isInSection, primaryNav } from "./nav";
import { NAV_ENTRIES, NAV_RULES } from "./nav-places";
import type { NavItem } from "./nav-types";
import { PET_PAGES } from "./pet-pages";

const PET_IDS = PET_PAGES.map((page) => page.id as string);
const USER = { role: "user" };

describe("Petdex and Weapondex in the Inventory (#6860)", () => {
	test("come first there, at their own addresses", () => {
		const inventory = primaryNav.find((item) => item.href === "/inventory");
		expect(
			inventory?.children
				?.slice(0, 2)
				.map((child): [string, string] => [child.title, child.href])
		).toEqual([
			["Petdex", "/pets"],
			["Weapondex", "/weapons"],
		]);
		expect(NAV_RULES.places[placeIn("inventory")]?.slice(0, 2)).toEqual([
			"pets",
			"weapons",
		]);
	});

	test("the pages of Petdex are still its own", () => {
		expect(NAV_RULES.places[placeIn("pets")]).toEqual(PET_IDS);
		expect([...headsOf(null, NAV_RULES)]).toEqual(
			PET_IDS.map((id): [string, string] => [id, "pets"])
		);
	});

	test("Inventory is open on both and on the pages below them", () => {
		const open = (pathname: string) =>
			primaryNav
				.filter((item) => isInSection(item, pathname, USER))
				.map((item) => item.title);
		for (const path of ["/pets", "/pets/mine", "/weapons", "/weapons/x"]) {
			expect([path, open(path)]).toEqual([path, ["Inventory"]]);
		}
	});

	test("one row is marked: the page's own", () => {
		const lit = (pathname: string) =>
			[...NAV_ENTRIES]
				.filter(
					([, entry]) =>
						!entry.external && isInSection(entry as NavItem, pathname, USER)
				)
				.map(([id]) => id);
		expect(lit("/pets")).toEqual(["pets"]);
		expect(lit("/pets/mine")).toEqual(["pets.mine"]);
		expect(lit("/weapons")).toEqual(["weapons"]);
		expect(lit("/weapons/x")).toEqual(["weapons"]);
	});
});
