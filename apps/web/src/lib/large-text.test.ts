/// <reference types="bun" />
// Text at 200% on a phone (large-text.css): the room round the words stays in
// the window, and at the usual text size nothing changes.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const SRC = join(import.meta.dir, "..");
const read = (path: string) => readFileSync(join(SRC, path), "utf8");

const css = read("large-text.css");
const REM = 16;
/** The narrowest phone the site is made for. */
const NARROWEST = 320;
const CAPPED = /--([\w-]+): min\(([\d.]+)rem, ([\d.]+)vw\);/g;
const MEDIA = /@media ([^{]+) \{/g;

const caps = [...css.matchAll(CAPPED)].map(([, name, rem, vw]) => ({
	name,
	rem: Number(rem),
	vw: Number(vw),
}));

describe("large text on a phone", () => {
	test("the room between things and the big headings have a cap", () => {
		expect(caps.map((cap) => cap.name)).toEqual([
			"spacing",
			"text-3xl",
			"text-4xl",
			"text-5xl",
		]);
	});

	test("the usual text size is the same from 320px up", () => {
		for (const { rem, vw } of caps) {
			expect((vw / 100) * NARROWEST).toBeCloseTo(rem * REM, 5);
		}
	});

	test("the other rules never show on a phone at the usual size", () => {
		const queries = [...css.matchAll(MEDIA)].map(([, query]) => query);
		expect(queries).toEqual(["(width < 19rem)"]);
		expect(19 * REM).toBeLessThan(NARROWEST);
	});

	test("the sheet is part of the site", () => {
		expect(read("index.css")).toContain('@import "./large-text.css";');
	});

	// A row to the screen's edge takes back the page's padding (`px-4`, in
	// `--spacing`). Said in rem it takes back more, and the page scrolls
	// sideways.
	test("what takes back the page's padding is in the same unit", () => {
		const bleed = read("index.css").split("@utility page-bleed")[1] ?? "";
		expect(bleed.slice(0, bleed.indexOf("}"))).not.toContain("1rem");
		expect(read("app/(site)/layout.tsx")).toContain(
			"[--page-side:calc(var(--spacing)*2)]"
		);
		expect(read("components/social/profile-header.tsx")).not.toContain(
			"calc(1rem+var(--page-side"
		);
	});
});
