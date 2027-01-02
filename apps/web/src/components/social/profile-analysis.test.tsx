/// <reference types="bun" />
// The period of a profile's Analysis tab is kept: it was "7 days" again after
// a look at another tab and Back.
import { expect, test } from "bun:test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";

import type { ProfileAnalysis } from "@/components/social/types";
import { deviceZone } from "@/lib/zone";

import { ANALYSIS_LIST, ProfileAnalysisTab } from "./profile-analysis";

const STEAM_ID = "76561197960287930";

/** The tab as if the API had answered for the week. */
function render() {
	const client = new QueryClient();
	client.setQueryData<ProfileAnalysis>(
		["social", "profile-analysis", STEAM_ID, "week", deviceZone()],
		{
			buckets: [
				{ label: "2026-10-20", seconds: 3600, sessions: 1 },
				{ label: "2026-10-21", seconds: 7200, sessions: 2 },
			],
			playtime: null,
			range: "week",
			servers: [],
		}
	);
	return renderToStaticMarkup(
		<QueryClientProvider client={client}>
			<ProfileAnalysisTab steamId={STEAM_ID} />
		</QueryClientProvider>
	);
}

test("the picked period is kept, and a word that is none is not", () => {
	const saved = new Map<string, string>();
	const store = {
		getItem: (key: string) => saved.get(key) ?? null,
		setItem: (key: string, text: string) => {
			saved.set(key, text);
		},
	};
	ANALYSIS_LIST.save({ range: "all" }, store);
	expect(ANALYSIS_LIST.read(store)).toEqual({ range: "all" });
	for (const key of saved.keys()) {
		saved.set(key, '{"range":"year"}');
	}
	expect(ANALYSIS_LIST.read(store)).toEqual({});
});

test("the tab waits for the kept period, and its buttons have a name", () => {
	const html = render();
	expect(html).toContain('data-list-memory="profile-analysis"');
	expect(html).toContain('aria-label="Period"');
});

test("one session is not 1 sessions", () => {
	const html = render();
	expect(html).toContain('title="2026-10-20: 1 session"');
	expect(html).toContain('title="2026-10-21: 2 sessions"');
});
