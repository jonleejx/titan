"use client";

import type {
	AdCountKind,
	AdPagePlace,
	SponsorCountInput,
} from "@hype/contracts/ad-earnings";
import type {
	SiteSponsorSurface,
	SponsorLine,
	SponsorSlot,
	SponsorSlots,
} from "@hype/contracts/sponsor-lines";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useRef } from "react";

import { sendCount, shell } from "@/components/social/view-source";
import { api } from "@/lib/api-client";
import {
	CLOSED_SPONSORS_COOKIE,
	closedSponsorsIn,
	closeSponsorCookie,
	openSponsorLine,
	withClosedSponsor,
} from "@/lib/closed-sponsors";
import { livePoll } from "@/lib/query-policy";

const REFRESH_MS = 5 * 60_000;
const KEY = ["chat", "sponsor"] as const;

/** Closed in this window: a browser may refuse the cookie. */
const closedHere = new Set<string>();

/** Titan Desktop keeps them in its storage: on a Mac it has no cookies. */
function closedBefore(place: AdPagePlace | undefined): string | undefined {
	if (place === "launcher") {
		return window.localStorage.getItem(CLOSED_SPONSORS_COOKIE) ?? undefined;
	}
	return typeof document === "undefined"
		? undefined
		: closedSponsorsIn(document.cookie);
}

function keepClosed(id: string, place: AdPagePlace | undefined) {
	closedHere.add(id);
	const before = closedBefore(place);
	if (place === "launcher") {
		window.localStorage.setItem(
			CLOSED_SPONSORS_COOKIE,
			withClosedSponsor(id, before)
		);
		return;
	}
	// biome-ignore lint/suspicious/noDocumentCookie: the Cookie Store API is not in every supported browser yet.
	document.cookie = closeSponsorCookie(id, before);
}

const stillOpen = (
	line: SponsorLine | null | undefined,
	place: AdPagePlace | undefined
): SponsorSlot => ({
	line:
		line && closedHere.has(line.id)
			? null
			: openSponsorLine(line, closedBefore(place)),
});

/** The chat page's line is the viewer's; the others are the same for all. */
async function readLine(surface: SiteSponsorSurface) {
	if (surface === "site") {
		return (await api.get<SponsorSlot>("/api/chat/sponsor")).line;
	}
	return (await api.get<SponsorSlots>("/api/chat/sponsor/slots"))[surface];
}

/**
 * The sponsor line of one place (titantf/titan#99, #953). It starts from
 * `initial`, the one the page came with, and is read again every five minutes,
 * so a line staff take down goes away. Once the slot is empty or closed it
 * stays empty until the next visit: nothing ever pops in while someone is
 * busy. Without an `initial` at all (the launcher) the first read fills it.
 * A line closed in one place goes from every place. `count` tells the site a
 * line was seen (once a visit) or opened, without who.
 */
export function useSponsorLine({
	initial,
	place,
	surface,
}: {
	initial?: SponsorLine | null;
	/**
	 * `launcher` is a page of Titan Desktop itself. Left out, it is read from
	 * the page: a browser, or a page of the website in Titan Desktop.
	 */
	place?: AdPagePlace;
	surface: SiteSponsorSurface;
}) {
	const queryClient = useQueryClient();
	const { data } = useQuery({
		enabled: initial !== null,
		initialData:
			initial === undefined ? undefined : () => stillOpen(initial, place),
		queryFn: async () => stillOpen(await readLine(surface), place),
		queryKey: [...KEY, surface, initial?.id ?? null],
		refetchInterval: livePoll((slot) => (slot?.line ? REFRESH_MS : false)),
		refetchOnWindowFocus: false,
		staleTime: REFRESH_MS,
	});
	const line = data?.line ?? null;
	const lineId = line?.id;
	/** The lines already counted as shown: another channel draws the slot anew. */
	const shown = useRef(new Set<string>());
	const count = useCallback(
		(kind: AdCountKind) => {
			if (!lineId || (kind === "shown" && shown.current.has(lineId))) {
				return;
			}
			if (kind === "shown") {
				shown.current.add(lineId);
			}
			sendCount("/api/chat/sponsor/count", {
				id: lineId,
				kind,
				place: place ?? (shell() === "launcher" ? "launcher" : "web"),
				surface,
			} satisfies SponsorCountInput);
		},
		[lineId, place, surface]
	);
	const close = () => {
		if (!lineId) {
			return;
		}
		keepClosed(lineId, place);
		queryClient.setQueriesData<SponsorSlot>({ queryKey: KEY }, (slot) =>
			slot?.line?.id === lineId ? { line: null } : slot
		);
	};
	return { close, count, line };
}
