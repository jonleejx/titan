/// <reference types="bun" />
// Completing the only running set empties the bench. The "Crafted" window is
// part of the bench, so the bench has to stay where it is (#6943).
import { expect, test } from "bun:test";
import type { ChemistryProgressView } from "@hype/contracts/chemistry";

import { renderWithSwitches } from "@/lib/testing/render-with-switches";

import { Bench } from "./bench";
import { BenchSection } from "./chemistry-page";

const NOTHING = "No set is running.";

const def = (name: string) => ({
	description: "",
	function: "",
	image: "/music.png",
	itemId: "6b17c15cc0fdef37b62cd290",
	legacyId: null,
	limited: false,
	name,
	price: 0,
	quality: "Rare",
	sale: 0,
	type: "Dispenser Music",
});

const FULL: ChemistryProgressView = {
	added: 200,
	eligible: 0,
	id: "6b17c15cc0fdef37b62cd292",
	needed: 200,
	protectedCopies: 0,
	rarity: "Divine",
	set: def("Divine Chemistry Set: Survivor"),
	startedAt: "2026-12-01T00:00:00.000Z",
	target: def("Survivor"),
};

test("the bench keeps its place, and its window, when the last set is done", () => {
	// React keeps what a component holds while the same one is in the same place.
	const bench = (runs: ChemistryProgressView[]) =>
		BenchSection({ runs }).props.children;
	for (const runs of [[FULL], []]) {
		expect(bench(runs).type).toBe(Bench);
		expect(bench(runs).key).toBeNull();
	}
});

test("an empty bench says that no set is running", () => {
	const empty = renderWithSwitches(<BenchSection runs={[]} />, null);
	expect(empty).toContain(NOTHING);
	expect(empty).not.toContain("<ul");

	const running = renderWithSwitches(<BenchSection runs={[FULL]} />, null);
	expect(running).toContain("200 of 200");
	expect(running).toContain("Complete");
	expect(running).not.toContain(NOTHING);
});
