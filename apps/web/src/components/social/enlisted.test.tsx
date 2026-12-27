/// <reference types="bun" />

// The profile header said "(2nd Gen)" for everybody with a join date, so for
// every player who joined on Titan 3 too.
import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

import type { ProfileView } from "@/components/social/types";
import { Enlisted } from "./enlisted";

const TAG = /<[^>]+>/g;

const text = (at: string | null, generation: 1 | 2 | 3) => {
	const enlisted: ProfileView["enlisted"] = { at, generation };
	return renderToStaticMarkup(<Enlisted enlisted={enlisted} />).replace(
		TAG,
		""
	);
};

describe("Enlisted", () => {
	test("names the Titan the player joined on", () => {
		expect(text("2026-03-14T12:00:00.000Z", 3)).toBe(
			"Enlisted on Mar 14, 2026 (3rd Gen)"
		);
		expect(text("2019-03-02T10:00:00.000Z", 2)).toBe(
			"Enlisted on Mar 2, 2019 (2nd Gen)"
		);
	});

	test("without a date only Titan 1 is very long ago", () => {
		expect(text(null, 1)).toBe("Enlisted sometime very long ago (1st Gen)");
		expect(text(null, 3)).toBe("Enlisted on Titan 3 (3rd Gen)");
	});
});
