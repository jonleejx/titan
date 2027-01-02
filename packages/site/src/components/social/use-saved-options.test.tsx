/// <reference types="bun" />
// The options of a posted post: the panel is never locked while one is saved
// (the keyboard would lose its place), so quick changes wait for each other.
import { afterAll, afterEach, expect, spyOn, test } from "bun:test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";

import { toast } from "@/lib/toast";

import { DEFAULT_REPLY_SETTINGS } from "./post-options-model";
import type { FeedPost } from "./types";
import { useSavedOptions } from "./use-saved-options";

const realFetch = globalThis.fetch;
const said = spyOn(toast, "success").mockImplementation(() => "");

afterEach(() => {
	globalThis.fetch = realFetch;
});

afterAll(() => {
	said.mockRestore();
});

const settled = () => new Promise((done) => setTimeout(done, 20));

test("two quick changes are saved in turn, the last one last", async () => {
	const answers: (() => void)[] = [];
	const bodies: unknown[] = [];
	globalThis.fetch = ((_url: string, init: RequestInit) => {
		const body = JSON.parse(String(init.body));
		bodies.push(body.replyAudience);
		return new Promise((done) => {
			answers.push(() =>
				done(Response.json({ options: { ...body, guildOnly: null } }))
			);
		});
	}) as unknown as typeof fetch;

	const got: ReturnType<typeof useSavedOptions>[] = [];
	const saved: string[] = [];
	const Panel = () => {
		got.push(
			useSavedOptions({ id: "post" } as FeedPost, (options) =>
				saved.push(options.replyAudience)
			)
		);
		return null;
	};
	renderToStaticMarkup(
		<QueryClientProvider client={new QueryClient()}>
			<Panel />
		</QueryClientProvider>
	);

	const change = (replyAudience: "followers" | "friends") =>
		got[0]?.setSettings({ ...DEFAULT_REPLY_SETTINGS, replyAudience });
	change("followers");
	change("friends");
	await settled();
	expect(bodies).toEqual(["followers"]);

	answers[0]?.();
	await settled();
	expect(bodies).toEqual(["followers", "friends"]);

	answers[1]?.();
	await settled();
	expect(saved).toEqual(["followers", "friends"]);
});
