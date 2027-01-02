/// <reference types="bun" />
// The setting is read every minute while it is on. A read that began before
// "Turn off" must not show it as on again.
import { afterEach, expect, test } from "bun:test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { useSaveAutoExchange } from "./use-auto-exchange";

const KEY = ["commerce", "auto-exchange"];
const realFetch = globalThis.fetch;

afterEach(() => {
	globalThis.fetch = realFetch;
});

test("a read from before the change does not undo it", async () => {
	globalThis.fetch = (() =>
		Promise.resolve(
			Response.json({ setting: null })
		)) as unknown as typeof fetch;
	const client = new QueryClient();
	const got: ReturnType<typeof useSaveAutoExchange>[] = [];
	const Page = () => {
		got.push(useSaveAutoExchange());
		return null;
	};
	renderToStaticMarkup(
		createElement(QueryClientProvider, { client }, createElement(Page))
	);

	const slow = Promise.withResolvers<unknown>();
	const read = client
		.fetchQuery({ queryFn: () => slow.promise, queryKey: KEY })
		.catch(() => undefined);
	await got[0]?.mutateAsync({ on: false });
	slow.resolve({ setting: { status: "on" } });
	await read;
	expect(client.getQueryData<unknown>(KEY)).toEqual({ setting: null });
});
