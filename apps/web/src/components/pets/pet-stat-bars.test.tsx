/// <reference types="bun" />
// The bars of a pet's stats (#6861): the lowest, the highest and a missing one.
import { expect, test } from "bun:test";
import { PET_STAT_BEST } from "@hype/contracts/pets/battle-scale";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { type KnownStats, PetStatBars, PetStatLegend } from "./pet-stat-bars";

const FILL = /style="width:([\d.]+)%"/g;
const LINE = /style="left:([\d.]+)%"/g;

const html = (node: ReactNode): string => renderToStaticMarkup(node);
const bars = (stats: KnownStats): string => html(<PetStatBars stats={stats} />);
const numbersOf = (text: string, pattern: RegExp): number[] =>
	[...text.matchAll(pattern)].map(([, pct]) => Number(pct));

test("each stat has its name, its number and the most it can be", () => {
	const text = bars({ attack: 87, defence: 75, health: 108 });
	expect(text).toContain(`Strength 270 of ${PET_STAT_BEST.strength}. `);
	expect(text).toContain(`Attack 87 of ${PET_STAT_BEST.attack}. `);
	expect(text).toContain(`Defence 75 of ${PET_STAT_BEST.defence}. `);
	expect(text).toContain(`Health 108 of ${PET_STAT_BEST.health}. `);
	// Four shapes, so colour is not what tells them apart.
	expect(text.split("<svg").length - 1).toBe(4);
	expect(numbersOf(text, FILL)[1]).toBeCloseTo(
		(87 / PET_STAT_BEST.attack) * 100,
		3
	);
});

test("the highest fills its bar and nothing gets past it", () => {
	expect(numbersOf(bars(PET_STAT_BEST), FILL)).toEqual([100, 100, 100, 100]);
	const past = bars({ attack: PET_STAT_BEST.attack + 50 });
	expect(numbersOf(past, FILL)).toEqual([100]);
});

test("the lowest still has a bar", () => {
	const text = bars({ attack: 1, defence: 1, health: 1 });
	expect(numbersOf(text, FILL)).toHaveLength(4);
	for (const pct of numbersOf(text, FILL)) {
		expect(pct).toBeGreaterThan(0);
		expect(pct).toBeLessThan(2);
	}
});

test("a stat that is not known has no bar and no 0", () => {
	const text = bars({ attack: 87, health: 108 });
	expect(text).not.toContain("Defence");
	expect(text).not.toContain("Strength");
	expect(text).not.toContain(">0<");
	expect(numbersOf(text, FILL)).toHaveLength(2);
	expect(bars({ strength: 200 })).toContain("Strength 200 of ");
	for (const none of [{}, null, undefined]) {
		expect(bars(none)).toBe("");
	}
});

test("a comparison says who has more, by sign, number and words", () => {
	const text = html(
		<PetStatBars
			against={{
				pets: [
					{ attack: 75, defence: 75, health: 90 },
					{ attack: 60, defence: 60, health: 120 },
					null,
				],
				who: "the best of the others",
			}}
			stats={{ attack: 87, defence: 75, health: 108 }}
		/>
	);
	expect(text).toContain(", 12 more than the best of the others. ");
	expect(text).toContain(", the same as the best of the others. ");
	expect(text).toContain(", 12 less than the best of the others. ");
	expect(text).toContain("▲");
	expect(text).toContain("▼");
	expect(numbersOf(text, LINE)).toHaveLength(4);
});

test("only what both have is compared, and nothing without another pet", () => {
	const stats = { attack: 87, defence: 75, health: 108 };
	const guard = html(
		<PetStatBars
			against={{ pets: [{ strength: 200 }], who: "the strongest guard" }}
			stats={stats}
		/>
	);
	expect(guard).toContain(", 70 more than the strongest guard. ");
	expect(numbersOf(guard, LINE)).toHaveLength(1);
	const alone = html(
		<PetStatBars against={{ pets: [], who: "the others" }} stats={stats} />
	);
	expect(alone).toBe(bars(stats));
	expect(html(<PetStatLegend who="the other pet" />)).toContain(
		"than the other pet"
	);
});
