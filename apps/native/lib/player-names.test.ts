/// <reference types="bun" />
// Steam names can hold chat colour tags (`<#ef8141>`), and the API sends a
// name as its player wrote it: every screen prints it with `playerName` (#6970).
import { expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(import.meta.dir, "..");
const SOURCE = /(?<!\.test)\.tsx?$/;
const CLEANED = /\bplayerName\([^()]*\)/g;
const RAW_NAME = /\b(?:actor|author|host|player|seller|user|winner)\??\.name\b/;

test("no screen prints a player's name as it was sent", () => {
	const sources = ["app", "components", "hooks", "lib"].flatMap((folder) =>
		readdirSync(join(ROOT, folder), { encoding: "utf8", recursive: true })
			.filter((path) => SOURCE.test(path))
			.map((path) => join(folder, path))
	);
	expect(sources.length).toBeGreaterThan(0);
	expect(
		sources.filter((path) =>
			RAW_NAME.test(readFileSync(join(ROOT, path), "utf8").replace(CLEANED, ""))
		)
	).toEqual([]);
});
