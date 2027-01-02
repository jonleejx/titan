import { expect, test } from "bun:test";

import { LIST_MEMORY_PREFIX } from "@hype/ui/lib/list-memory";

import { forgetTableSort, readSort, sortText } from "./use-table-sort";

test("a table's order survives being written down", () => {
	for (const sort of [
		{ desc: true, id: "score" },
		{ desc: false, id: "s-all" },
		null,
	]) {
		expect(readSort(sortText(sort))).toEqual(sort);
	}
	expect(sortText({ id: "rank" })).toBe("rank");
});

test("a new ranking lets go of the sorted column of its own table only", () => {
	const entries = new Map([
		[`${LIST_MEMORY_PREFIX}table-countries`, '{"sort":"-kills"}'],
		[`${LIST_MEMORY_PREFIX}table-other`, '{"sort":"-kills"}'],
	]);
	forgetTableSort("countries", {
		getItem: (key) => entries.get(key) ?? null,
		setItem: (key, value) => {
			entries.set(key, value);
		},
	});
	expect(entries.get(`${LIST_MEMORY_PREFIX}table-countries`)).toBe("{}");
	expect(entries.get(`${LIST_MEMORY_PREFIX}table-other`)).toBe(
		'{"sort":"-kills"}'
	);
});
