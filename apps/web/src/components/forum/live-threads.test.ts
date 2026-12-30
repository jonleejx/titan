/// <reference types="bun" />
import { describe, expect, test } from "bun:test";

import { withLiveThreads } from "./live-threads";
import type { ThreadListItem } from "./types";

const thread = (id: string, comments = 0) =>
	({ comments, id }) as ThreadListItem;

describe("withLiveThreads", () => {
	test("a thread that came in live stands on top", () => {
		const items = withLiveThreads([thread("c")], [thread("b"), thread("a")]);
		expect(items.map((t) => t.id)).toEqual(["c", "b", "a"]);
	});

	test("once the feed has it, the feed's newer copy shows, once", () => {
		const items = withLiveThreads(
			[thread("c", 0)],
			[thread("pinned"), thread("c", 4), thread("a")]
		);
		expect(items.map((t) => [t.id, t.comments])).toEqual([
			["pinned", 0],
			["c", 4],
			["a", 0],
		]);
	});
});
