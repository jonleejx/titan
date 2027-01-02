/// <reference types="bun" />

import { expect, test } from "bun:test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";

import { ME_QUERY_KEY } from "@/lib/live/query-keys";

import { NewGiveawayButton } from "./new-giveaway-button";

const render = (client: QueryClient) =>
	renderToStaticMarkup(
		<QueryClientProvider client={client}>
			<NewGiveawayButton onOpen={() => undefined} />
		</QueryClientProvider>
	);

test("a visitor gets a way to sign in, not a dead button", () => {
	const client = new QueryClient();
	client.setQueryData(ME_QUERY_KEY, null);
	const html = render(client);
	expect(html).toContain("Sign in to give away items");
	expect(html).toContain(encodeURIComponent("/arcade/giveaways"));
	expect(html).not.toContain("New giveaway");
});

test("it waits while the account is still being read", () => {
	const html = render(new QueryClient());
	expect(html).toContain("New giveaway");
	expect(html).not.toContain("Sign in");
});
