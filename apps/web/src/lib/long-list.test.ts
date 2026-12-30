import { afterEach, describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { longList } from "./long-list";

class Card {
	readonly offsetHeight: number;
	constructor(offsetHeight: number) {
		this.offsetHeight = offsetHeight;
	}
}

const real = {
	document: globalThis.document,
	HTMLElement: globalThis.HTMLElement,
};
afterEach(() => {
	Object.assign(globalThis, real);
});

/** What `longList` writes on a list with cards of these heights. */
function written(heights: number[], lite = true): Record<string, string> {
	Object.assign(globalThis, {
		document: { documentElement: { hasAttribute: () => lite } },
		HTMLElement: Card,
	});
	const styles: Record<string, string> = {};
	longList({
		children: heights.map((height) => new Card(height)),
		style: {
			setProperty: (name: string, value: string) => {
				styles[name] = value;
			},
		},
	} as unknown as HTMLElement);
	return styles;
}

describe("the height of cards that low performance mode does not draw", () => {
	test("is the usual height of the list's first twelve cards", () => {
		expect(written([300, 320, 340])).toEqual({ "--long-card": "320px" });
		// The rest isn't drawn yet: its height is only the guess.
		expect(written([...new Array<number>(12).fill(300), 256, 256])).toEqual({
			"--long-card": "300px",
		});
	});

	test("leaves out a child without a height, such as a closed window", () => {
		expect(written([0, 300, 300])).toEqual({ "--long-card": "300px" });
		expect(written([])).toEqual({});
	});

	test("measures nothing without low performance mode", () => {
		expect(written([300], false)).toEqual({});
		expect(() => longList(null)).not.toThrow();
	});

	test("is the height that lite.css uses", () => {
		const css = readFileSync(join(import.meta.dir, "../lite.css"), "utf8");
		expect(css).toContain(
			"contain-intrinsic-block-size: auto var(--long-card, 16rem);"
		);
	});
});
