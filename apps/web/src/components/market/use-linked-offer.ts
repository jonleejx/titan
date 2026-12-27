"use client";

import type { Route } from "next";
import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";

import { TRADING_PAGES } from "@/config/trading-pages";

const OFFER_HASH = /^#trade-([a-f0-9]{24})$/u;
const OFFER_ID = /^[a-f0-9]{24}$/u;

/** The offer that the address names, or null. */
function linkedOfferId(): string | null {
	const [, linked] = OFFER_HASH.exec(window.location.hash) ?? [];
	if (linked) {
		return linked;
	}
	const asked = new URLSearchParams(window.location.search).get("offer");
	return asked && OFFER_ID.test(asked) ? asked : null;
}

/** Reading on for an offer ends here: a long history is not loaded whole. */
export const MAX_OFFERS_READ = 500;

interface Pages {
	fetchNextPage: () => unknown;
	hasNextPage: boolean;
	isFetchingNextPage: boolean;
	isFetchNextPageError: boolean;
}

/**
 * What to do for the linked offer now. `wait`: a page is on its way, or it
 * failed and "Load more" is there to try again.
 */
export function linkedOfferStep(
	id: string,
	ids: readonly string[],
	{
		answered,
		hasNextPage,
		isFetchingNextPage,
		isFetchNextPageError,
	}: Omit<Pages, "fetchNextPage"> & { answered: boolean }
): "history" | "load" | "show" | "stop" | "wait" {
	if (ids.includes(id)) {
		return "show";
	}
	if (!hasNextPage) {
		return answered ? "history" : "stop";
	}
	if (ids.length >= MAX_OFFERS_READ) {
		return "stop";
	}
	return isFetchingNextPage || isFetchNextPageError ? "wait" : "load";
}

/**
 * Brings the offer of the address into view once the list is there (#2030),
 * loading page after page until it is in the list (#3322): `#trade-<id>` from
 * its notification, `?offer=<id>` from `!offers` in game, whose links cannot
 * carry a hash (#1935). With `answered`, an offer that is on no page was
 * answered meanwhile: the address moves on to the history.
 */
export function useLinkedOffer(
	ids: readonly string[],
	{ answered, loaded }: { answered: boolean; loaded: boolean },
	{
		fetchNextPage,
		hasNextPage,
		isFetchingNextPage,
		isFetchNextPageError,
	}: Pages
) {
	const router = useRouter();
	const done = useRef(false);
	useEffect(() => {
		if (!loaded || done.current) {
			return;
		}
		const id = linkedOfferId();
		const step = id
			? linkedOfferStep(id, ids, {
					answered,
					hasNextPage,
					isFetchingNextPage,
					isFetchNextPageError,
				})
			: "stop";
		if (step === "wait") {
			return;
		}
		if (step === "load") {
			fetchNextPage();
			return;
		}
		done.current = true;
		const anchor = `trade-${id}`;
		if (step === "show") {
			document.getElementById(anchor)?.scrollIntoView({ block: "center" });
		} else if (step === "history") {
			router.replace(`${TRADING_PAGES.history.path}#${anchor}` as Route);
		}
	}, [
		answered,
		fetchNextPage,
		hasNextPage,
		ids,
		isFetchingNextPage,
		isFetchNextPageError,
		loaded,
		router,
	]);
}
