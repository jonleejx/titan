/// <reference types="bun" />
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const ENTRANT_TIME =
	/<span className="shrink-0 whitespace-nowrap [^"]*">\s*<RelativeTime date=\{e\.createdAt\}/;

const ENTRANTS_KEPT =
	/function EntrantsCard[\s\S]*?placeholderData: keepPreviousData[\s\S]*?"entries", entryCount\]/;

const source = readFileSync(
	new URL("./giveaway-detail.tsx", import.meta.url),
	"utf8"
);

test("an entrant's time stays on one line beside a long name", () => {
	expect(source).toMatch(ENTRANT_TIME);
});

test("the entrants stay in sight when somebody joins", () => {
	expect(source).toMatch(ENTRANTS_KEPT);
});

test("a list that the server cut off says so", () => {
	expect(source).toContain("list.length < entryCount");
});
