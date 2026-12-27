/// <reference types="bun" />
import { describe, expect, mock, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

import { retryFailed, WidgetFailed } from "./widget-failed";

describe("a widget whose data did not load", () => {
	test("says so and has a button to try again", () => {
		const html = renderToStaticMarkup(
			<WidgetFailed queries={[]}>Could not load the drops.</WidgetFailed>
		);
		expect(html).toContain("Could not load the drops.");
		expect(html).toContain("Try again</button>");
	});

	test("reads again only what is missing", () => {
		const missing = mock(() => undefined);
		const loaded = mock(() => undefined);
		retryFailed([
			{ data: undefined, refetch: missing },
			{ data: { items: [] }, refetch: loaded },
		]);
		expect(missing).toHaveBeenCalledTimes(1);
		expect(loaded).not.toHaveBeenCalled();
	});
});
