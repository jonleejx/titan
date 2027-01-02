/// <reference types="bun" />
// "Claim all" collects the weekly rewards too: a press on one of them meanwhile
// would claim it twice, and the second answer is an error.
import { expect, test } from "bun:test";
import type { DailiesState } from "@hype/contracts/progression";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";

import { WeeklyPlaytime } from "./weekly-playtime";

const TIER: DailiesState["weekly"][number] = {
	claimable: true,
	claimed: false,
	hours: 10,
	items: [],
	key: "w10",
	reward: "Legendary Chest",
};

/** A disabled button keeps the keyboard focus, so it says so in aria. */
const OFF = 'aria-disabled="true"';
const BUTTON = /<button[^>]*>/;
const claimButton = (busy: boolean) =>
	renderToStaticMarkup(
		<QueryClientProvider client={new QueryClient()}>
			<WeeklyPlaytime
				busy={busy}
				onClaim={() => undefined}
				tiers={[TIER]}
				weeklyHours={12}
			/>
		</QueryClientProvider>
	).match(BUTTON)?.[0] ?? "";

test("a weekly reward has no second press while Claim all runs", () => {
	expect(claimButton(false)).not.toContain(OFF);
	expect(claimButton(true)).toContain(OFF);
});
