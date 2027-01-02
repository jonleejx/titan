"use client";

// The keepers of the designer's page: the one of the design on it, and those
// of the designs that left it before everything was kept (draft-outbox.ts).
import type { ThemeDesign } from "@hype/contracts/theme-designs";
import { type QueryClient, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useSyncExternalStore } from "react";

import { DESIGNS_KEY } from "@/components/flair/flair-key";
import { errorMessage } from "@/lib/api-client";
import { toast } from "@/lib/toast";

import { canRetry, changeList, designsApi, withDesign } from "./designs-api";
import {
	type DraftBody,
	DraftKeeper,
	type DraftPort,
	type DraftState,
} from "./draft-keeper";
import { DraftOutbox, type LeftDraft } from "./draft-outbox";

export type DesignKeeper = DraftKeeper<ThemeDesign>;

/** One for the whole site: it outlives the designer's page. */
const outbox = new DraftOutbox<ThemeDesign>();
const NONE: readonly LeftDraft<ThemeDesign>[] = [];
const noneLeft = () => NONE;

/** The requests of a keeper that nobody listens to yet. */
const QUIET: DraftPort<ThemeDesign> = {
	create: designsApi.create,
	keep: designsApi.keep,
	onKept: () => undefined,
	onRefused: () => undefined,
	onState: () => undefined,
	retry: canRetry,
};

/**
 * Puts a kept design in the list. A list that is on its way now may have been
 * read before: it is asked for again.
 */
async function putInList(client: QueryClient, design: ThemeDesign) {
	changeList(client, (old) => withDesign(old, design));
	const which = { queryKey: DESIGNS_KEY };
	if (client.isFetching(which) > 0) {
		await client.cancelQueries(which);
		await client.invalidateQueries(which);
	}
}

/** What the member hears of a design that is not on the page any more. */
const leftPort = (
	client: QueryClient,
	keeper: DesignKeeper
): DraftPort<ThemeDesign> => ({
	...QUIET,
	onGivenUp: ({ name }) =>
		toast.error(`Your changes to "${name}" are not kept yet.`, {
			action: { label: "Try again", onClick: () => outbox.again(keeper) },
			description: "We cannot reach the server. Do not close this tab.",
			duration: Number.POSITIVE_INFINITY,
		}),
	onKept: (design) => {
		putInList(client, design).catch(() => undefined);
	},
	onRefused: (error, { name }) =>
		toast.error(`Your changes to "${name}" could not be kept.`, {
			description: errorMessage(error),
		}),
});

/** What the page does with the answers for the design on it. */
interface PageEars {
	onKept: (design: ThemeDesign) => void;
	onState: (state: DraftState) => void;
}

export function useDraftKeeper(owner: string | null, page: PageEars) {
	const client = useQueryClient();
	const keeper = useRef<DesignKeeper | null>(null);
	/** The account of the design on the page. */
	const account = useRef(owner);
	const mounted = useRef(true);
	const all = useSyncExternalStore(outbox.watch, outbox.all, noneLeft);

	/** Whether the design of this keeper is still the one on the page. */
	const isOn = (own: DesignKeeper | null) =>
		mounted.current && keeper.current === own;

	const pagePort = (own: DesignKeeper): DraftPort<ThemeDesign> => ({
		...QUIET,
		onKept: (design) => {
			changeList(client, (old) => withDesign(old, design));
			if (isOn(own)) {
				page.onKept(design);
			}
		},
		onRefused: (error) => toast.error(errorMessage(error)),
		onState: (state) => {
			if (isOn(own)) {
				page.onState(state);
			}
		},
	});
	const take = (own: DesignKeeper) => {
		outbox.take(own);
		own.reopen(pagePort(own));
	};
	const putAway = (own: DesignKeeper, of: string | null) =>
		outbox.put(of, own, leftPort(client, own));

	/** The keeper of a design: its own one while it still has to send. */
	const keeperOf = (id: string | null): DesignKeeper =>
		(id === null ? null : outbox.find(owner, id)) ??
		new DraftKeeper<ThemeDesign>(id, QUIET);

	/** Puts a keeper on the page; the one before goes on without it. */
	const putOn = (own: DesignKeeper | null) => {
		const before = keeper.current;
		keeper.current = own;
		if (before && before !== own) {
			putAway(before, account.current);
		}
		account.current = owner;
		if (own) {
			take(own);
		}
	};

	/** Keeps a change to a design that is not on the page. */
	const keepOther = (id: string, body: DraftBody) => {
		const own = keeperOf(id);
		own.change(body);
		putAway(own, owner);
	};

	/** The design is deleted: nothing of it may be sent any more. */
	const drop = (own: DesignKeeper | null) => {
		if (own) {
			own.drop();
			outbox.take(own);
		}
	};

	// Everything in here is read from refs, or stays the same on every render.
	// biome-ignore lint/correctness/useExhaustiveDependencies: once per visit to the page
	useEffect(() => {
		mounted.current = true;
		if (keeper.current) {
			take(keeper.current);
		}
		const close = () => keeper.current?.close();
		const again = () => keeper.current?.again();
		window.addEventListener("pagehide", close);
		window.addEventListener("online", again);
		return () => {
			window.removeEventListener("pagehide", close);
			window.removeEventListener("online", again);
			mounted.current = false;
			if (keeper.current) {
				putAway(keeper.current, account.current);
			}
		};
	}, []);

	return {
		drop,
		isOn,
		keepOther,
		keeper,
		keeperOf,
		/** The designs of this account that are still to be sent. */
		left: all.filter((draft) => draft.owner === owner),
		putOn,
	};
}
