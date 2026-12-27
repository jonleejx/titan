/// <reference types="bun" />

// When the server reads the private lists of Messages for the first HTML
// (#3117). The read is passed in, so lib/api is not mocked.
import { describe, expect, test } from "bun:test";

import type { apiGet } from "@/lib/api";
import { readChatLists } from "@/lib/chat-lists";

const INBOX = "/api/social/messages";

/** Asks for `path` and tells what was read; the paths in `down` fail. */
async function ask(path: string, dest = "document", down: string[] = []) {
	const read: string[] = [];
	const lists = await readChatLists(
		new Headers({ "sec-fetch-dest": dest, "x-request-path": path }),
		((from: string) => {
			read.push(from);
			return down.includes(from)
				? Promise.reject(new Error("down"))
				: Promise.resolve({ from });
		}) as typeof apiGet
	);
	return { lists: lists as unknown, read: read.sort() };
}

describe("readChatLists", () => {
	test("reads the three lists for a full load of Messages", async () => {
		const { lists, read } = await ask("/messages?from=menu");
		expect(read).toEqual([
			"/api/chat/channels",
			"/api/social/group-chats",
			INBOX,
		]);
		expect(lists).toEqual({
			channels: { from: "/api/chat/channels" },
			chats: { from: "/api/social/group-chats" },
			inbox: { from: INBOX },
		});
	});

	test("a list that fails is left out, the others stay", async () => {
		const { lists } = await ask("/messages", "document", [INBOX]);
		expect(lists).toEqual({
			channels: { from: "/api/chat/channels" },
			chats: { from: "/api/social/group-chats" },
			inbox: undefined,
		});
	});

	test("reads nothing for a prefetch, Chat or an open conversation", async () => {
		expect((await ask("/messages", "empty")).read).toEqual([]);
		expect((await ask("/chat")).read).toEqual([]);
		expect((await ask("/messages/guild")).read).toEqual([]);
	});
});
