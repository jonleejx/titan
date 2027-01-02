/// <reference types="bun" />

// What the window of one of TF2's own looks offers: no second unlock while it is
// not known what the player owns, and none that the server would refuse (#6867).
import { describe, expect, test } from "bun:test";
import type { SaleRules } from "@hype/contracts/commerce";
import type { WardrobeResponse } from "@hype/contracts/wardrobe";
import { QueryClientProvider } from "@tanstack/react-query";

import { WARDROBE_KEY } from "@/components/commerce/use-site-shop";
import { createQueryClient } from "@/components/providers";
import {
	allSwitches,
	renderWithSwitches,
} from "@/lib/testing/render-with-switches";
import type { Me } from "@/lib/types";

import { LookAction } from "./look-action";
import { wardrobeDto } from "./look-list";

const LOOK = wardrobeDto({
	id: "unusual-34",
	image: "",
	kind: "unusual",
	name: "Purple Energy",
});
const ENDED: SaleRules = {
	endsAt: "2026-01-01T00:00:00.000Z",
	left: null,
	limit: null,
	plusOnly: false,
	startsAt: null,
};
const PLUS_ONLY: SaleRules = { ...ENDED, endsAt: null, plusOnly: true };
const ME = {
	balances: { credits: 90_000 },
	profile: { plusUntil: null },
	user: { id: "u1" },
} as unknown as Me;
const noop = () => undefined;

/** The buttons for a player who owns `owned`; "failed": that did not load. */
function action(
	owned: readonly string[] | "failed",
	rules?: SaleRules
): string {
	const client = createQueryClient({ me: ME, switches: allSwitches(true) });
	// A failed read stays failed in the one render there is.
	client.setDefaultOptions({ queries: { retryOnMount: false } });
	const key = [...WARDROBE_KEY, "u1"];
	if (owned === "failed") {
		client
			.getQueryCache()
			.build(client, { queryKey: key })
			.setState({ error: new Error("No answer"), status: "error" });
	} else {
		client.setQueryData(key, {
			equipped: {},
			items: [],
			owned,
		} as unknown as WardrobeResponse);
	}
	return renderWithSwitches(
		<QueryClientProvider client={client}>
			<LookAction item={LOOK} onUnlocked={noop} rules={rules} />
		</QueryClientProvider>,
		null
	);
}

describe("the action of a TF2 look", () => {
	test("unlocks one that is for sale", () => {
		expect(action([])).toContain("Hold to unlock for");
	});

	test("offers a retry, not an unlock, when the owned ones did not load", () => {
		const html = action("failed");
		expect(html).toContain("Couldn&#x27;t check if you own this");
		expect(html).not.toContain("Hold to unlock for");
	});

	test("says why one is not for sale to this player", () => {
		const ended = action([], ENDED);
		expect(ended).toContain("Sale ended");
		expect(ended).not.toContain("Hold to unlock for");
		const plus = action([], PLUS_ONLY);
		expect(plus).toContain("Get Titan+ to unlock");
		expect(plus).toContain('href="/plus"');
	});

	test("lets an owner wear it after the sale", () => {
		expect(action([LOOK.id], ENDED)).toContain("Wear it");
	});
});
