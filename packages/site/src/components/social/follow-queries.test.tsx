/// <reference types="bun" />
// A follow, friend or bell change whose answer got lost may be saved all the
// same. The button goes back first and then shows what the server has, also in
// a list row, which never asks by itself.
import {
	afterAll,
	afterEach,
	beforeEach,
	describe,
	expect,
	spyOn,
	test,
} from "bun:test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";

import { toast } from "@/lib/toast";

import { type FollowLink, followKeys, useSetFollow } from "./follow-queries";
import { useFriendAction } from "./friend-queries";
import { useSetPostBell } from "./post-bell-queries";

const STEAM_ID = "76561198000000001";
const KEY = followKeys.status(STEAM_ID);
const LINK: FollowLink = {
	followedBy: true,
	following: false,
	notifyPosts: false,
};
const FRIENDS: FollowLink = { ...LINK, following: true };

const realFetch = globalThis.fetch;
const failed = spyOn(toast, "error");

beforeEach(() => {
	failed.mockClear();
});

afterEach(() => {
	globalThis.fetch = realFetch;
});

afterAll(() => {
	failed.mockRestore();
});

/**
 * Sends one change that fails with `refusal`, or without any answer, while the
 * server has `saved`. Gives back what the page shows in the end.
 */
async function shownAfter(
	before: FollowLink,
	saved: FollowLink,
	useChange: () => () => Promise<unknown>,
	refusal?: () => Response
) {
	globalThis.fetch = ((_path: unknown, init?: RequestInit) => {
		if (init?.method === "GET") {
			return Promise.resolve(Response.json(saved));
		}
		return refusal
			? Promise.resolve(refusal())
			: Promise.reject(new TypeError("Failed to fetch"));
	}) as unknown as typeof fetch;
	const client = new QueryClient();
	client.setQueryData(KEY, before);
	const changes: (() => Promise<unknown>)[] = [];
	const Page = () => {
		changes.push(useChange());
		return null;
	};
	renderToStaticMarkup(
		<QueryClientProvider client={client}>
			<Page />
		</QueryClientProvider>
	);
	await changes[0]?.().catch(() => undefined);
	// The read that follows is answered at once.
	await new Promise((done) => setTimeout(done, 20));
	return client.getQueryData<FollowLink>(KEY);
}

const useFollow = () => {
	const { mutateAsync } = useSetFollow(STEAM_ID);
	return () => mutateAsync(true);
};

const useUnfollow = () => {
	const { mutateAsync } = useSetFollow(STEAM_ID);
	return () => mutateAsync(false);
};

describe("a change whose answer got lost", () => {
	test("a follow that was saved shows as followed", async () => {
		expect(await shownAfter(LINK, FRIENDS, useFollow)).toEqual(FRIENDS);
		expect(failed).toHaveBeenCalledWith("Could not follow. Try again.");
	});

	test("an unfollow says so, and not that the follow failed", async () => {
		expect(await shownAfter(FRIENDS, LINK, useUnfollow)).toEqual(LINK);
		expect(failed).toHaveBeenCalledWith("Could not unfollow. Try again.");
	});

	test("an accepted friend request shows the friend", async () => {
		const useAccept = () => {
			const { mutateAsync } = useFriendAction(STEAM_ID, "Ana");
			return () => mutateAsync("accept");
		};
		expect(await shownAfter(LINK, FRIENDS, useAccept)).toEqual(FRIENDS);
	});

	test("the bell shows what was saved", async () => {
		const rings = { ...FRIENDS, notifyPosts: true };
		const useBell = () => {
			const { mutateAsync } = useSetPostBell(STEAM_ID, "Ana");
			return () => mutateAsync(true);
		};
		expect(await shownAfter(FRIENDS, rings, useBell)).toEqual(rings);
	});
});

test("a refused follow goes back and gives the server's reason", async () => {
	const refusal = () =>
		Response.json({ error: { code: "NO", message: "No" } }, { status: 409 });
	expect(await shownAfter(LINK, LINK, useFollow, refusal)).toEqual(LINK);
	expect(failed).toHaveBeenCalledWith("No");
});
