/// <reference types="bun" />

// The stage must not move when the friends on it are known (#3118).
import { expect, test } from "bun:test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";

import { FriendsPlaying } from "./friends-playing";

test("holds its place in the server's HTML, unseen and off", () => {
	const html = renderToStaticMarkup(
		<QueryClientProvider client={new QueryClient()}>
			<FriendsPlaying servers={[]} steamId="76561198000000002" />
		</QueryClientProvider>
	);
	expect(html).toContain('class="playlist-all invisible"');
	expect(html).toContain("disabled");
	expect(html).toContain("Start a party");
});
