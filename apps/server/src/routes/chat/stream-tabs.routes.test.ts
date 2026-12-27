// A player with a dozen chat tabs gets live chat in all of them: each tab has
// the stream of its channel and the one of the channel list.
import { afterAll, expect, test } from "bun:test";

import { callApi, makeUser, registerGuildTestDb } from "../guilds-test-kit";

const { closeChatStreams } = await import("./stream");
const { stopChatFeed } = await import("../../services/chat/live/feed");

afterAll(async () => {
	closeChatStreams();
	await stopChatFeed();
});
registerGuildTestDb();

const TABS = 12;

test("a dozen chat tabs of one player are all live", async () => {
	const user = await makeUser();
	const open = await Promise.all(
		Array.from({ length: TABS }, () => [
			callApi("GET", "/api/chat/stream?channel=global", user),
			callApi("GET", "/api/chat/stream?channel=global&list=1", user),
		]).flat()
	);
	try {
		expect(open.filter((res) => res.status !== 200)).toHaveLength(0);
	} finally {
		await Promise.all(open.map((res) => res.body?.cancel()));
	}
});
