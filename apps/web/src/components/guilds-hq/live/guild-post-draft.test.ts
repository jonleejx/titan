import { describe, expect, test } from "bun:test";

import { readDraft } from "@/lib/form-draft";

import {
	type GuildPostDraft,
	keptGuildPost,
	NO_GUILD_POST,
} from "./guild-post-draft";

const WRITTEN: GuildPostDraft = {
	audience: "everyone",
	content: "Raid tonight at nine",
	settings: { approveReplies: true, replyAudience: "followers" },
};

describe("a guild post being written", () => {
	test("comes back after a refresh with who may read and answer it", () => {
		const raw = JSON.stringify(keptGuildPost(WRITTEN));
		expect(readDraft(raw, NO_GUILD_POST)).toEqual(WRITTEN);
	});

	test("an emptied box keeps nothing, so the next post is for the guild", () => {
		expect(keptGuildPost({ ...WRITTEN, content: "" })).toEqual(NO_GUILD_POST);
	});
});
