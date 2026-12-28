import { expect, test } from "bun:test";
import { QueryClient } from "@tanstack/react-query";

import { commentsKey, readListsAgain } from "./comment-query";

const lists = (...ids: string[]) => {
	const client = new QueryClient();
	for (const id of ids) {
		client.setQueryData(commentsKey(id), { items: [] });
	}
	return {
		client,
		old: () =>
			ids.filter(
				(id) => client.getQueryState(commentsKey(id))?.isInvalidated === true
			),
	};
};

test("a change on a comment's page reaches the post and the comments above", () => {
	const { client, old } = lists("post", "comment", "map/koth_harvest");
	expect(old()).toEqual([]);
	readListsAgain(client, "post");
	expect(old()).toEqual(["post", "comment"]);
});

test("the comments of a page that is no post are read again too", () => {
	const { client, old } = lists(
		"map/koth_harvest",
		"comment",
		"map/cp_dustbowl"
	);
	readListsAgain(client, "map/koth_harvest");
	expect(old()).toEqual(["map/koth_harvest", "comment"]);
});
