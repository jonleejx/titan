/// <reference types="bun" />

// The staff activity list on /admin (#1459): 500 rows at once froze the page.
import { expect, test } from "bun:test";
import type { ServerLogRow } from "@hype/contracts/admin";
import { renderToStaticMarkup } from "react-dom/server";

import { LOG_ROWS_STEP, LogTable } from "./activity-panel";

const rows = (count: number): ServerLogRow[] =>
	Array.from({ length: count }, (_, at) => ({
		_id: `log-${at}`,
		createdAt: "2026-12-24T12:00:00.000Z",
		explanation: "",
		hostname: "Titan 1",
		id: `log-${at}`,
		message: `Action ${at}`,
		name: "Scout",
		status: "optional",
		steamId: "76561198000000001",
	}));

const html = (count: number) =>
	renderToStaticMarkup(<LogTable empty="Nothing." rows={rows(count)} />);

test("a long list draws its first rows and says how many are left", () => {
	const text = html(500);
	// The header's row and the first rows.
	expect(text.split("<tr")).toHaveLength(LOG_ROWS_STEP + 2);
	expect(text).toContain("Show more");
	expect(text).toContain(String(500 - LOG_ROWS_STEP));
});

test("a short list has no button", () => {
	const text = html(LOG_ROWS_STEP);
	expect(text.split("<tr")).toHaveLength(LOG_ROWS_STEP + 2);
	expect(text).not.toContain("Show more");
});

test("the entry of a link comes first and is marked, however far down (#3323)", () => {
	const text = renderToStaticMarkup(
		<LogTable empty="Nothing." linked="log-480" rows={rows(500)} />
	);
	// No more rows than without a link.
	expect(text.split("<tr")).toHaveLength(LOG_ROWS_STEP + 2);
	expect(text.split('aria-current="true"')).toHaveLength(2);
	expect(text.indexOf("Action 480")).toBeGreaterThan(-1);
	expect(text.indexOf("Action 480")).toBeLessThan(text.indexOf("Action 0<"));
	expect(text.split("Action 480")).toHaveLength(2);
});

test("a link to an entry that is not in the list marks nothing", () => {
	const text = renderToStaticMarkup(
		<LogTable empty="Nothing." linked="log-900" rows={rows(3)} />
	);
	expect(text).not.toContain("aria-current");
	expect(text.indexOf("Action 0<")).toBeLessThan(text.indexOf("Action 1<"));
});

test("no rows: the empty text", () => {
	expect(html(0)).toContain("Nothing.");
});
