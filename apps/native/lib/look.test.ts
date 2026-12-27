/// <reference types="bun" />
// The app looks and speaks like the website.
import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(import.meta.dir, "..");
const SOURCE = /(?<!\.test)\.tsx?$/;

/** On a phone `font-mono` is a code font; the website shows no code font. */
const CODE_FONT = /\bfont-mono\b/;
/** Still to change; take a file out of this list once it is done. */
const CODE_FONT_LEFT = [
	"app/lottery.tsx",
	"app/servers/[id].tsx",
	"app/settings/licenses.tsx",
	"app/settings/notifications.tsx",
	"components/server-row.tsx",
	"components/ui.tsx",
];

/** The website says Trade offers, Received, Sent and Lottery. */
const OTHER_WORDS = /"(?:Trades|Incoming|Outgoing|Weekly lottery)"/;

const sources = ["app", "components"].flatMap((folder) =>
	readdirSync(join(ROOT, folder), { encoding: "utf8", recursive: true })
		.filter((path) => SOURCE.test(path))
		.map((path) => `${folder}/${path.replaceAll("\\", "/")}`)
);
const filesWith = (pattern: RegExp) =>
	sources.filter((path) =>
		pattern.test(readFileSync(join(ROOT, path), "utf8"))
	);

describe("the look and words of the website", () => {
	test("numbers do not use a code font", () => {
		expect(sources.length).toBeGreaterThan(0);
		expect(
			filesWith(CODE_FONT).filter((path) => !CODE_FONT_LEFT.includes(path))
		).toEqual([]);
	});

	test("pages and tabs have the website's names", () => {
		expect(filesWith(OTHER_WORDS)).toEqual([]);
	});
});
