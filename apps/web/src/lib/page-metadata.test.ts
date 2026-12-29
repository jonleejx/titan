/// <reference types="bun" />

import { expect, test } from "bun:test";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { Glob } from "bun";

const APP = join(import.meta.dir, "../app");
const TITLE_ONLY =
	/metadata: Metadata = \{\s*(?:\.\.\.NOINDEX,\s*)?title: "[^"]*",?\s*\};/;

/**
 * Pages nobody shares: one player's record behind an id, and forms that change
 * something that is already there.
 */
const NOT_SHARED =
	/\[[^\]]+\]|@modal|blog\/|two-step|trade-ban|notifications|settings\/|setup|mine/;

test("a page with a fixed address says what it is, not only its title (#5351)", async () => {
	const bare: string[] = [];
	for await (const file of new Glob("**/page.tsx").scan(APP)) {
		const path = file.replaceAll("\\", "/");
		if (path.startsWith("(site)/admin") || NOT_SHARED.test(path)) {
			continue;
		}
		if (TITLE_ONLY.test(await readFile(join(APP, file), "utf8"))) {
			bare.push(path);
		}
	}
	expect(bare).toEqual([]);
});
