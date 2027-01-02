/// <reference types="bun" />
import { afterEach, describe, expect, setSystemTime, test } from "bun:test";

import { pageResults } from "./page-search";

afterEach(() => {
	setSystemTime();
});

const found = (query: string, at: string): string[] => {
	setSystemTime(new Date(at));
	return pageResults(query, null).map((page) => page.href);
};

describe("the Christmas pages in the search (#6997)", () => {
	for (const year of [2026, 2027]) {
		test(`found from 1 December ${year} to 2 January, 16:00 UTC`, () => {
			const from = `${year}-12-01T00:00:00.000Z`;
			const last = `${year + 1}-01-02T15:59:59.999Z`;
			for (const at of [from, last]) {
				expect(found("advent", at)).toContain("/advent");
				expect(found("secret santa", at)).toContain("/secret-santa");
			}
			const before = `${year}-11-30T23:59:59.999Z`;
			const after = `${year + 1}-01-02T16:00:00.000Z`;
			for (const at of [before, after]) {
				expect(found("advent", at)).not.toContain("/advent");
				expect(found("secret santa", at)).not.toContain("/secret-santa");
			}
		});
	}
});
