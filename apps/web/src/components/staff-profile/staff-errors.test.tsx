/// <reference types="bun" />
// A failed request on the Staff view: what is on screen stays, and the first
// one can be tried again.
import { expect, test } from "bun:test";
import type { StaffActionPage } from "@hype/contracts/staff-profile";
import {
	type InfiniteData,
	QueryClient,
	QueryClientProvider,
} from "@tanstack/react-query";
import {
	AppRouterContext,
	type AppRouterInstance,
} from "next/dist/shared/lib/app-router-context.shared-runtime";
import {
	PathnameContext,
	SearchParamsContext,
} from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { deviceZone } from "@/lib/zone";

import { RecentActions } from "./staff-actions";
import { StaffView } from "./staff-view";

const USER = "user-1";
const ACTIONS = ["staff-profile", USER, "actions", "all"];
const FAILED = { error: new Error("No answer"), status: "error" } as const;

/** A failed query stays failed: nothing loads it again on the way in. */
const newClient = () =>
	new QueryClient({ defaultOptions: { queries: { retryOnMount: false } } });

const queryOf = (client: QueryClient, queryKey: string[]) =>
	client.getQueryCache().build(client, { queryKey });

const render = (client: QueryClient, node: ReactNode) =>
	renderToStaticMarkup(
		<AppRouterContext.Provider value={{} as AppRouterInstance}>
			<PathnameContext.Provider value="/u/1/staff">
				<SearchParamsContext.Provider value={new URLSearchParams()}>
					<QueryClientProvider client={client}>{node}</QueryClientProvider>
				</SearchParamsContext.Provider>
			</PathnameContext.Provider>
		</AppRouterContext.Provider>
	);

test("a Staff view that did not load says why and can be tried again", () => {
	const client = newClient();
	queryOf(client, ["staff-profile", USER, deviceZone()]).setState(FAILED);
	const html = render(client, <StaffView userId={USER} />);
	expect(html).toContain("No answer");
	expect(html).toContain("Retry");
});

test("actions that did not load can be tried again", () => {
	const client = newClient();
	queryOf(client, ACTIONS).setState(FAILED);
	const html = render(client, <RecentActions userId={USER} />);
	expect(html).toContain("load the actions");
	expect(html).toContain("Retry");
});

test("a further page that failed leaves the actions and is told once", () => {
	const client = newClient();
	client.setQueryData<InfiniteData<StaffActionPage, string | null>>(ACTIONS, {
		pageParams: [null],
		pages: [
			{
				items: [
					{
						createdAt: "2026-12-25T10:00:00.000Z",
						href: null,
						id: "action-1",
						reason: "Spamming the chat",
						revoked: false,
						source: "ban",
						target: null,
						where: "Website",
					},
				],
				nextCursor: "next",
			},
		],
	});
	queryOf(client, ACTIONS).setState({
		...FAILED,
		fetchMeta: { fetchMore: { direction: "forward" } },
	});
	const html = render(client, <RecentActions userId={USER} />);
	expect(html).toContain("Spamming the chat");
	expect(html).toContain("load more actions");
	expect(html).not.toContain("load the actions");
});
