// Where the staff page of the weapon votes goes when its page has none left.
import { describe, expect, test } from "bun:test";

import { lastSuggestionsHref } from "./balance-links";

const QUERY = { page: 2, sort: "new", view: "passed" } as const;
const PATH = "/admin/servers/balance/x1000/suggestions";

describe("lastSuggestionsHref", () => {
	test("a page that is there stays", () => {
		expect(lastSuggestionsHref("x1000", QUERY, 2)).toBeNull();
		expect(lastSuggestionsHref("x1000", { ...QUERY, page: 1 }, 1)).toBeNull();
	});

	test("the last vote of page 2 is decided: page 1 still has votes", () => {
		expect<string | null>(lastSuggestionsHref("x1000", QUERY, 1)).toBe(
			`${PATH}?page=1&sort=new&view=passed`
		);
	});

	test("the order, the view and the weapon stay", () => {
		expect<string | null>(
			lastSuggestionsHref(
				"x1000",
				{ page: 9, sort: "votes", view: "open", weapon: "the_ubersaw" },
				3
			)
		).toBe(`${PATH}?page=3&sort=votes&view=open&weapon=the_ubersaw`);
	});
});
