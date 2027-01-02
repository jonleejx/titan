import { expect, test } from "bun:test";

import { browserAddress } from "./browser-address";

test("the launcher's link leaves the site's own origin, for the browser", () => {
	expect(browserAddress("https://titan.tf", "/bank/ads")).toBe(
		"https://www.titan.tf/bank/ads"
	);
});

test("a site without the www address keeps its own", () => {
	expect(browserAddress("http://localhost:3001", "/bank/ads")).toBe(
		"http://localhost:3001/bank/ads"
	);
});
