/// <reference types="bun" />
// A search in the picker says when the emotes or the emoji did not load.
import { expect, test } from "bun:test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";

import { useEmojiList } from "./emoji-tab";
import { EMOTES_QUERY_KEY, useEmotes } from "./emote-picker";
import { Found } from "./emote-popover";

const EMOJI_KEY = ["emoji-list"];
const NOTHING = "Nothing found";

/** As a read that failed is on the page: not asked for again by the render. */
const newClient = () =>
	new QueryClient({ defaultOptions: { queries: { retryOnMount: false } } });

const fail = (client: QueryClient, queryKey: readonly string[]) =>
	client.prefetchQuery({
		queryFn: () => Promise.reject(new Error("No connection.")),
		queryKey,
	});

function Search() {
	return (
		<Found
			emoji={useEmojiList()}
			list={{ draw: () => [], emotes: useEmotes() }}
			onPick={() => undefined}
			q="pog"
			roomy={false}
		/>
	);
}

const markup = (client: QueryClient) =>
	renderToStaticMarkup(
		<QueryClientProvider client={client}>
			<Search />
		</QueryClientProvider>
	);

test("emotes that did not load are not 'nothing found'", async () => {
	const client = newClient();
	client.setQueryData(EMOJI_KEY, []);
	await fail(client, EMOTES_QUERY_KEY);
	const html = markup(client);
	expect(html).toContain("load emotes");
	expect(html).toContain("Retry");
	expect(html).not.toContain(NOTHING);
});

test("emoji that did not load are not 'nothing found'", async () => {
	const client = newClient();
	client.setQueryData(EMOTES_QUERY_KEY, { items: [], quota: null });
	await fail(client, EMOJI_KEY);
	const html = markup(client);
	expect(html).toContain("load emoji");
	expect(html).not.toContain(NOTHING);
});

test("with both read and no match, nothing was found", () => {
	const client = newClient();
	client.setQueryData(EMOJI_KEY, []);
	client.setQueryData(EMOTES_QUERY_KEY, { items: [], quota: null });
	const html = markup(client);
	expect(html).toContain(NOTHING);
	expect(html).not.toContain("Retry");
});
