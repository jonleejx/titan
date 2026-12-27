/// <reference types="bun" />

// The server's HTML of the list on Messages (#3117): with what the server read
// it holds the real lists, so nothing waits for the page's scripts.
import { describe, expect, test } from "bun:test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
	AppRouterContext,
	type AppRouterInstance,
} from "next/dist/shared/lib/app-router-context.shared-runtime";
import { renderToStaticMarkup } from "react-dom/server";

import { channel } from "@/components/chat/chat-test-fixtures";
import type { ChatLists } from "@/lib/chat-lists";

import { ChannelListPane } from "./channel-list-pane";

const LISTS: ChatLists = {
	channels: {
		channels: [channel()],
		emotes: {},
		global: { players: 0, slots: 0 },
		live: "0-0",
		reads: {},
	},
	chats: { emotes: {}, groups: [], guild: null, invites: [] },
	inbox: { emotes: {}, items: [], nextCursor: null },
};

const START = "[scroll-initial-target:nearest]";
const LEFT_OUT = "not-supports-[scroll-initial-target:nearest]:hidden";

const html = (initial?: ChatLists, playersFirst = true) =>
	renderToStaticMarkup(
		<AppRouterContext.Provider value={{} as AppRouterInstance}>
			<QueryClientProvider client={new QueryClient()}>
				<ChannelListPane
					activeChat={null}
					activeId={null}
					activePlayer={null}
					initial={initial}
					onSelect={() => undefined}
					playersFirst={playersFirst}
				/>
			</QueryClientProvider>
		</AppRouterContext.Provider>
	);

describe("the list of Messages in the server's HTML", () => {
	test("holds what the server read, without a loading screen", () => {
		const page = html(LISTS);
		expect(page).toContain("Titan Payload");
		expect(page).toContain("No messages yet. Press New message");
		expect(page).not.toContain("Loading channels");
		expect(page).not.toContain("Loading your messages");
		expect(page).not.toContain("Loading your group chats");
	});

	test("loads in the browser when the server read nothing", () => {
		expect(html()).toContain("Loading your group chats");
	});

	test("opens at the players before the scripts run", () => {
		expect(html(LISTS)).toContain(START);
		expect(html(LISTS)).toContain(LEFT_OUT);
	});

	test("Chat starts at its channels", () => {
		expect(html(LISTS, false)).not.toContain(START);
	});
});
