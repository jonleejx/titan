// The credits (#6998): CONTRIBUTORS.md follows the list, and nobody is on it
// without a source.
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import {
	CONTRIBUTORS,
	contributorsOfUpdate,
	MAKERS,
	sourceLink,
} from "../../packages/contracts/src/contributors";
import { UPDATE_SLUG_RE } from "../../packages/contracts/src/updates-limits";
import { creditsData } from "../contributors/game";
import { FILES } from "../contributors/write";

const ROOT = join(import.meta.dir, "..", "..");
const ASCII = /^[\t\n -~]+$/;
const ADDRESS = /^https:\/\/[\w.-]+\/\S+$/;

test.each(FILES)(
	"%s is up to date: bun scripts/contributors/write.ts",
	(path, content) => {
		const file = readFileSync(join(ROOT, path), "utf8");
		expect(file.replaceAll("\r\n", "\n")).toBe(content());
	}
);

test("!credits names everybody, in characters TF2 can show", () => {
	const data = creditsData();
	for (const { name } of [...CONTRIBUTORS, ...MAKERS]) {
		expect(data).toContain(name);
	}
	expect(data).toMatch(ASCII);
});

test("an update names the people whose work is in it", () => {
	const updates = CONTRIBUTORS.flatMap(({ work }) =>
		work.flatMap((item) => item.updates ?? [])
	);
	expect(updates.length).toBeGreaterThan(0);
	for (const { slug } of updates) {
		expect(slug).toMatch(UPDATE_SLUG_RE);
		expect(contributorsOfUpdate(slug).length).toBeGreaterThan(0);
	}
	expect(contributorsOfUpdate("no-such-update")).toEqual([]);
});

test("everybody is listed once, and every line has a source", () => {
	const ids = CONTRIBUTORS.map(({ id }) => id);
	expect(new Set(ids).size).toBe(ids.length);
	const sources = [
		...CONTRIBUTORS.flatMap(({ work }) => work.map((item) => item.sources)),
		...MAKERS.map(({ source }) => [source]),
	];
	for (const list of sources) {
		expect(list.length).toBeGreaterThan(0);
		for (const source of list) {
			expect(sourceLink(source).href).toMatch(ADDRESS);
		}
	}
});
