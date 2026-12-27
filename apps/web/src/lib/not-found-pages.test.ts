/// <reference types="bun" />
/**
 * A not found page without its own title leaves the browser tab at the bare
 * site name, so somebody with ten tabs open cannot tell which one is broken.
 */
import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const APP = join(import.meta.dir, "../app");
const TITLE = /export const metadata: Metadata = \{ title: \S/;

/** A dialog over a page keeps that page's title. */
const PAGES = readdirSync(APP, { encoding: "utf8", recursive: true })
	.map((path) => path.replaceAll("\\", "/"))
	.filter(
		(path) => path.endsWith("not-found.tsx") && !path.includes("@modal/")
	);

describe("not-found.tsx", () => {
	test("there are some to check", () => {
		expect(PAGES.length).toBeGreaterThan(10);
	});

	test("each one names the browser tab", () => {
		const bare = PAGES.filter(
			(path) => !TITLE.test(readFileSync(join(APP, path), "utf8"))
		);
		expect(bare).toEqual([]);
	});
});
