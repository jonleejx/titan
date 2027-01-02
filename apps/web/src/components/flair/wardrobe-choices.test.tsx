/// <reference types="bun" />

// A list the server could not fill with TF2's taunts and stances says so and can
// be read again (#6867); it looked whole before.
import { describe, expect, test } from "bun:test";
import type { WardrobeCatalog } from "@hype/contracts/wardrobe";
import { QueryClientProvider } from "@tanstack/react-query";

import { createQueryClient } from "@/components/providers";
import {
	allSwitches,
	renderWithSwitches,
} from "@/lib/testing/render-with-switches";

import type { LookListKind } from "./look-slots";
import { WardrobeChoices } from "./wardrobe-choices";

const noop = () => undefined;

function choices(kind: LookListKind, catalog: WardrobeCatalog): string {
	const client = createQueryClient({ me: null, switches: allSwitches(true) });
	client.setQueryData(["wardrobe-catalog"], catalog);
	return renderWithSwitches(
		<QueryClientProvider client={client}>
			<WardrobeChoices
				equipped={{}}
				kind={kind}
				onLocked={noop}
				onPick={noop}
				owned={new Set<string>()}
				pending={false}
			/>
		</QueryClientProvider>,
		null
	);
}

describe("the Wardrobe list", () => {
	test("offers to try again while TF2's poses are missing", () => {
		const html = choices("pose", { items: [], partial: true });
		expect(html).toContain("own poses did not load.");
		expect(html).toContain("Try again");
	});

	test("says nothing about it in a whole list, or for the effects", () => {
		expect(choices("pose", { items: [] })).not.toContain("Try again");
		expect(choices("unusual", { items: [], partial: true })).not.toContain(
			"Try again"
		);
	});
});
