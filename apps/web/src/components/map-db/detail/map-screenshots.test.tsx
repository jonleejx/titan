/// <reference types="bun" />
// A failed load of a map's screenshots says so, also while nobody can send one.
import { describe, expect, test } from "bun:test";
import type { GalleryPage } from "@hype/contracts/gallery";
import { GALLERY_SUBMISSION_LIMITS } from "@hype/contracts/gallery-submissions";
import type { GallerySubmission } from "@hype/contracts/gallery-submissions-schemas";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
	AppRouterContext,
	type AppRouterInstance,
} from "next/dist/shared/lib/app-router-context.shared-runtime";
import { SearchParamsContext } from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import { renderToStaticMarkup } from "react-dom/server";

import {
	mySubmissionsQuery,
	submissionsStatusQuery,
} from "@/components/gallery/submit/submissions";
import { ME_QUERY_KEY } from "@/lib/live/query-keys";

import { MapScreenshots } from "./map-screenshots";
import { mapPicturesQuery } from "./map-screenshots-data";

const MAP = { name: "koth_harvest_final", title: "Harvest" };
const BUSY = new Error("busy");
const CLOSED = { limits: GALLERY_SUBMISSION_LIMITS, open: false };
const NO_PICTURES = { images: [], total: 0 } as unknown as GalleryPage;
const FAILED = "load the screenshots";

const WAITING: GallerySubmission = {
	caption: "My roof",
	createdAt: "2026-12-01T00:00:00.000Z",
	decidedAt: null,
	galleryKey: null,
	height: 1080,
	id: "a",
	imageUrl: "/api/gallery/submissions/a/image",
	map: MAP.name,
	place: "map",
	rejectReason: null,
	showName: true,
	status: "pending",
	takenDown: false,
	width: 1920,
	year: 2026,
};

/** The panel once each load has ended: with its answer, or with an error. */
function draw({
	mine,
	pictures,
	status,
}: {
	/** The viewer's own screenshots; left out: signed out. */
	mine?: GallerySubmission[];
	pictures: Error | GalleryPage;
	status: Error | typeof CLOSED;
}) {
	const client = new QueryClient({
		// The failed load is shown as it is, not started again.
		defaultOptions: { queries: { retry: false, retryOnMount: false } },
	});
	const ended = (queryKey: readonly unknown[], answer: unknown) => {
		if (answer instanceof Error) {
			client
				.getQueryCache()
				.build(client, { queryKey })
				.setState({ error: answer, status: "error" });
		} else {
			client.setQueryData(queryKey, answer);
		}
	};
	ended(mapPicturesQuery(MAP.name).queryKey, pictures);
	ended(submissionsStatusQuery.queryKey, status);
	ended(ME_QUERY_KEY, mine ? { user: { id: "me", role: "user" } } : null);
	ended(mySubmissionsQuery.queryKey, { items: mine ?? [] });
	return renderToStaticMarkup(
		<AppRouterContext.Provider value={{} as AppRouterInstance}>
			<SearchParamsContext.Provider value={new URLSearchParams()}>
				<QueryClientProvider client={client}>
					<MapScreenshots map={MAP} />
				</QueryClientProvider>
			</SearchParamsContext.Provider>
		</AppRouterContext.Provider>
	);
}

describe("the screenshots of a map that did not load", () => {
	test("offer Retry while sending is closed", () => {
		const out = draw({ pictures: BUSY, status: CLOSED });
		expect(out).toContain(FAILED);
		expect(out).toContain("Retry");
	});

	test("offer Retry when the state of sending did not load either", () => {
		const out = draw({ pictures: BUSY, status: BUSY });
		expect(out).toContain(FAILED);
		expect(out).toContain("Retry");
	});

	test("say so above the player's own waiting one", () => {
		const out = draw({ mine: [WAITING], pictures: BUSY, status: CLOSED });
		expect(out).toContain("My roof");
		expect(out.indexOf(FAILED)).toBeGreaterThan(-1);
		expect(out.indexOf(FAILED)).toBeLessThan(out.indexOf("My roof"));
	});
});

test("no screenshot and nothing to send: no panel", () => {
	expect(draw({ pictures: NO_PICTURES, status: CLOSED })).toBe("");
});
