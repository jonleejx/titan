/// <reference types="bun" />
// The hub is read every minute and on focus. A read that began before a press
// must not put the contract back on the board.
import { afterEach, expect, test } from "bun:test";
import type { ContractsHub } from "@hype/contracts/contracts-hub";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { CONTRACTS_HUB_KEY } from "@/lib/live/query-keys";

import { sampleHub } from "./sample-hub";
import type { HubActions } from "./types";
import { useHubActions } from "./use-hub-actions";

const realFetch = globalThis.fetch;

afterEach(() => {
	globalThis.fetch = realFetch;
});

test("a read from before the press does not undo it", async () => {
	const before = sampleHub(Date.UTC(2026, 10, 30), "busy");
	const after: ContractsHub = { ...before, contracts: [] };
	globalThis.fetch = (() =>
		Promise.resolve(
			Response.json({ hub: after, name: "A job" })
		)) as unknown as typeof fetch;
	const client = new QueryClient();
	client.setQueryData(CONTRACTS_HUB_KEY, before);

	const got: HubActions[] = [];
	const Page = () => {
		got.push(useHubActions(before));
		return null;
	};
	renderToStaticMarkup(
		createElement(QueryClientProvider, { client }, createElement(Page))
	);

	const slow = Promise.withResolvers<ContractsHub>();
	const read = client
		.fetchQuery({ queryFn: () => slow.promise, queryKey: CONTRACTS_HUB_KEY })
		.catch(() => undefined);
	expect(await got[0]?.onTake("a")).toBeNull();
	slow.resolve(before);
	await read;
	expect(
		client.getQueryData<ContractsHub>(CONTRACTS_HUB_KEY)?.contracts
	).toEqual([]);
});
