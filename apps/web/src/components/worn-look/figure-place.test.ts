/// <reference types="bun" />
import { describe, expect, test } from "bun:test";

import { createFigurePlace } from "./figure-place";

/** Figures that note how often each was dropped. */
function figures() {
	const drops: Record<string, number> = {};
	return {
		drops,
		make: (name: string) => {
			drops[name] = 0;
			return () => {
				drops[name] = (drops[name] ?? 0) + 1;
			};
		},
	};
}

describe("the place of the figure on show", () => {
	test("keeps the old figure until the new one is drawn", () => {
		const place = createFigurePlace();
		const { drops, make } = figures();
		const old = make("old");
		place.show(old);
		place.leave(old, true);
		expect(place.filled()).toBe(true);
		expect(drops).toEqual({ old: 0 });
		place.show(make("next"));
		expect(drops).toEqual({ next: 0, old: 1 });
	});

	test("drops a figure that was replaced before it was drawn", () => {
		const place = createFigurePlace();
		const { drops, make } = figures();
		const old = make("old");
		place.show(old);
		place.leave(old, true);
		for (const name of ["a", "b", "c"]) {
			place.leave(make(name), true);
		}
		expect(drops).toEqual({ a: 1, b: 1, c: 1, old: 0 });
		expect(place.filled()).toBe(true);
	});

	test("drops a figure at once where it may not stay", () => {
		const place = createFigurePlace();
		const { drops, make } = figures();
		const old = make("old");
		place.show(old);
		place.leave(old, false);
		expect(drops).toEqual({ old: 1 });
		expect(place.filled()).toBe(false);
	});

	test("cleared, leaves nothing behind and drops nothing twice", () => {
		const place = createFigurePlace();
		const { drops, make } = figures();
		const old = make("old");
		place.show(old);
		place.show(old);
		place.leave(old, true);
		place.clear();
		place.clear();
		expect(drops).toEqual({ old: 1 });
		expect(place.filled()).toBe(false);
	});
});
