/// <reference types="bun" />

import { expect, test } from "bun:test";
import { SearchParamsContext } from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import { renderToStaticMarkup } from "react-dom/server";

import { EventFilters } from "./event-filters";

const signedOut = (query: string, types: string[] = []) =>
	renderToStaticMarkup(
		<SearchParamsContext.Provider value={new URLSearchParams(query)}>
			<EventFilters signedIn={false} types={types} />
		</SearchParamsContext.Provider>
	);

test("a visitor can turn off Going when the address asks for it", () => {
	expect(signedOut("going=1")).toContain("Going");
	expect(signedOut("going=1", ["MvM"])).toContain("Going");
});

test("a visitor is not offered Going", () => {
	expect(signedOut("")).toBe("");
	expect(signedOut("", ["MvM"])).not.toContain("Going");
});
