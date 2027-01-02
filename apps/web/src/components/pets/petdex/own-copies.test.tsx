/// <reference types="bun" />
// "Your pets" on the page of a species (#5941): "You have no ..." only when it
// is known that none is on an expedition, in a stadium or for sale.
import { expect, test } from "bun:test";
import type { PetDexMineResponse } from "@hype/contracts/pets/dex";
import type { AwayPetsResponse } from "@hype/contracts/pets/mine";
import { QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";

import { createQueryClient } from "@/components/providers";
import { allSwitches } from "@/lib/testing/render-with-switches";
import type { Me } from "@/lib/types";

import { PETS_KEY } from "../pet-api";
import { OwnCopies } from "./own-copies";

const AWAY_KEY = [...PETS_KEY, "away"];

/** A signed-in player with no Seal at home. */
function noSealAtHome() {
	const client = createQueryClient({
		me: { user: { id: "u1" } } as unknown as Me,
		switches: allSwitches(true),
	});
	client.setQueryData<PetDexMineResponse>([...PETS_KEY, "dex", "seal"], {
		pets: [],
		total: 0,
	});
	return client;
}

const draw = (client: ReturnType<typeof createQueryClient>) =>
	renderToStaticMarkup(
		<QueryClientProvider client={client}>
			<OwnCopies name="Seal" />
		</QueryClientProvider>
	);

test("says that you have none when none is away either", () => {
	const client = noSealAtHome();
	client.setQueryData(AWAY_KEY, { pets: [] } as unknown as AwayPetsResponse);
	expect(draw(client)).toContain("You have no Seal now.");
});

test("says nothing while the pets that are away are being read", () => {
	expect(draw(noSealAtHome())).toBe("");
});

test("says so when the pets that are away could not be read (#6955)", async () => {
	const client = noSealAtHome();
	// Without it the first render starts over and hides the error.
	client.setQueryDefaults(AWAY_KEY, { retryOnMount: false });
	await client.prefetchQuery({
		queryFn: () => Promise.reject(new Error("offline")),
		queryKey: AWAY_KEY,
		retry: false,
	});
	expect(client.getQueryState(AWAY_KEY)?.status).toBe("error");
	const page = draw(client);
	expect(page).toContain("could not be loaded");
	expect(page).toContain("Retry");
	expect(page).not.toContain("You have no Seal now.");
});
