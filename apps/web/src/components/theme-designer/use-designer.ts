"use client";

import { type FlairLoadout, wearFlair } from "@hype/contracts/flair-catalog";
import type {
	ThemeDesign,
	ThemeDesignPlace,
} from "@hype/contracts/theme-designs";
import type { ThemeLook } from "@hype/contracts/theme-look";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";

import { DESIGNS_KEY } from "@/components/flair/flair-key";
import { useMyFlair } from "@/components/flair/use-my-flair";
import { useLeaveWarning } from "@/hooks/use-leave-warning";
import { useMe } from "@/hooks/use-me";
import { errorMessage } from "@/lib/api-client";
import { toast } from "@/lib/toast";

import { freeName, lookOf } from "./design-model";
import {
	changeList,
	designsApi,
	PLACE_KIND,
	PLACE_WORN,
	startLook,
	themeAsLook,
	useSpreadLook,
	withDesign,
} from "./designs-api";
import { bodyOf, restOf, resumed } from "./draft-body";
import type { DraftState } from "./draft-keeper";
import { withLeft } from "./draft-outbox";
import { readLocalDraft, writeLocalDraft } from "./local-draft";
import { type HistoryWay, LookHistory } from "./look-history";
import { droppedLine } from "./look-parts";
import { type DesignKeeper, useDraftKeeper } from "./use-draft-keeper";
import {
	lastUsed,
	PUT_ON,
	placesOf,
	TAKEN_OFF,
	withoutDesign,
} from "./worn-places";

/** The design on the page, with the changes made so far. */
export interface Working {
	/** Null until the server knows it. */
	id: string | null;
	look: ThemeLook;
	name: string;
	/** The last saved look, null before the first save. */
	saved: ThemeLook | null;
}

/** A look, or what makes the next one from the look on the page. */
type LookChange = ThemeLook | ((old: ThemeLook) => ThemeLook);

const NOTHING_WORN: FlairLoadout = {};
const NO_STEPS = { redo: false, undo: false };
const NO_ITEMS: ReadonlySet<string> = new Set();

export const workingOf = (design: ThemeDesign): Working | null => {
	const look = lookOf(design);
	return look && { id: design.id, look, name: design.name, saved: design.look };
};

/**
 * Everything the designer page does with the member's designs: the one being
 * worked on, its draft on the server (or on the device without Titan+), and
 * saving, wearing, renaming, copying and deleting.
 */
export function useDesigner() {
	const me = useMe();
	const client = useQueryClient();
	const { mine } = useMyFlair(Boolean(me.data));
	const steamId = me.data?.profile?.steamId;
	const owner = me.data?.user.id ?? null;
	const spread = useSpreadLook(steamId);
	const query = useQuery({
		enabled: Boolean(me.data),
		queryFn: designsApi.list,
		queryKey: DESIGNS_KEY,
		staleTime: Number.POSITIVE_INFINITY,
	});
	const list = me.data ? query.data : undefined;
	const plus = list?.plus === true;
	const equipped = (me.data && mine.data?.equipped) || NOTHING_WORN;
	const owned = me.data && mine.data ? new Set(mine.data.owned) : NO_ITEMS;

	const [working, setWorking] = useState<Working | null>(null);
	const [state, setState] = useState<DraftState | null>(null);
	const [busy, setBusy] = useState<"change" | "save" | "wear" | null>(null);
	/** The newest design, for answers and drags that come before the next render. */
	const now = useRef<Working | null>(null);
	/** A save, a revert or a delete is under way: one at a time. */
	const saving = useRef<boolean>(false);
	const history = useRef(new LookHistory());
	const [ways, setWays] = useState(NO_STEPS);
	const opened = useRef(false);
	/** Grows with every design put on the page. */
	const turn = useRef(0);

	const show = (next: Working | null) => {
		now.current = next;
		setWorking(next);
	};

	/** Notes the look that a change replaces, for undo. */
	const note = (before: ThemeLook) => {
		history.current.changed(before, Date.now());
		setWays(history.current.ways);
	};

	const drafts = useDraftKeeper(owner, {
		onKept: (design) => {
			// A new design has its id from its first request on.
			if (now.current?.id === null) {
				show({ ...now.current, id: design.id });
			}
		},
		onState: setState,
	});
	const { drop, isOn, keeper, keeperOf, left } = drafts;
	useLeaveWarning(state === "failed");

	/**
	 * Puts a design on the page; what it replaces is sent first. One that still
	 * has changes on their way comes with those, not with the older look.
	 */
	const open = (next: Working, found?: DesignKeeper) => {
		turn.current += 1;
		const own = plus ? (found ?? keeperOf(next.id)) : null;
		history.current = new LookHistory();
		setWays(NO_STEPS);
		setState(null);
		show(own?.unsent ? { ...next, ...own.unsent } : next);
		drafts.putOn(own);
	};

	const keep = (next: Working) => {
		if (plus) {
			keeper.current?.change(bodyOf(next));
			return;
		}
		const { id, look, name } = next;
		setState(writeLocalDraft(owner, { id, look, name }) ? "kept" : "refused");
	};

	const change = (part: Partial<Pick<Working, "look" | "name">>) => {
		if (now.current) {
			if (part.look && part.look !== now.current.look) {
				note(now.current.look);
			}
			const next = { ...now.current, ...part };
			show(next);
			keep(next);
		}
	};
	const setLook = (look: LookChange) => {
		if (now.current) {
			change({
				look: typeof look === "function" ? look(now.current.look) : look,
			});
		}
	};

	/** One step back or on. */
	const go = (way: HistoryWay) => {
		const at = now.current;
		const look = at && history.current.go(way, at.look);
		if (look) {
			const next = { ...at, look };
			setWays(history.current.ways);
			show(next);
			keep(next);
		}
	};

	/**
	 * Sets the look of the design on the page now, and of no later one. It is
	 * one step to undo, also right after a slider or another whole look.
	 */
	const hold = () => {
		const at = turn.current;
		return (look: LookChange) => {
			if (turn.current === at) {
				history.current.endStep();
				setLook(look);
				history.current.endStep();
			}
		};
	};

	/** The names in use, also of designs the server does not know yet. */
	const names = () => {
		const here = keeper.current?.unsent;
		return [
			...(list?.designs ?? []),
			...left.map(({ body }) => body),
			...(here ? [here] : []),
		].map(({ name }) => name);
	};
	/** A new design, kept from its first change on. */
	const start = (look: ThemeLook, name?: string, keepNow = false) => {
		const next: Working = {
			id: null,
			look,
			name: freeName(names(), name),
			saved: null,
		};
		open(next);
		if (keepNow) {
			keep(next);
		}
	};
	const startNew = async () => start(await startLook(equipped));
	const startFrom = async (theme: string, name: string) =>
		start(await themeAsLook(theme, owned), name, true);
	const copy = (design: Pick<Working, "look" | "name">) =>
		start(design.look, design.name, true);

	const ready =
		!me.isPending && (!me.data || (query.isSuccess && !mine.isPending));
	// Opens the first design once, when the answers are in. The functions above
	// change with every render and none of them may open a second one.
	// biome-ignore lint/correctness/useExhaustiveDependencies: runs once, on `ready`
	useEffect(() => {
		if (!ready || opened.current) {
			return;
		}
		opened.current = true;
		const local = resumed(readLocalDraft(owner), list);
		if (local) {
			open(local);
			if (plus) {
				writeLocalDraft(owner, null);
				keep(local);
			}
			return;
		}
		// One the server never heard of is in no list: this is the way back to it.
		const lost = plus && left.filter(({ id }) => id === null).at(-1);
		if (lost) {
			open({ id: null, ...lost.body, saved: null }, lost.keeper);
			return;
		}
		const last = list && lastUsed(list);
		const kept = last && workingOf(last);
		if (kept) {
			open(kept);
		} else {
			startNew();
		}
	}, [ready]);

	/** Runs the one request that settles the whole design. */
	const alone = async (
		kind: "change" | "save" | "wear",
		own: DesignKeeper | null,
		run: () => Promise<void>
	): Promise<boolean> => {
		saving.current = true;
		setBusy(kind);
		let done = false;
		try {
			await run();
			done = true;
		} catch (error) {
			// The page shows the changes still, so they are kept after all.
			own?.giveBack();
			toast.error(errorMessage(error));
		}
		saving.current = false;
		setBusy(null);
		return done;
	};

	/** Sends one save, and puts the design on in `place`. */
	const send = async (
		at: Working,
		own: DesignKeeper | null,
		place?: ThemeDesignPlace
	) => {
		const body = bodyOf(at);
		const known = (await own?.settle(body)) ?? at.id;
		const make = () => own?.make(body) ?? designsApi.create(body);
		const id = known ?? (await make()).id;
		own?.named(id);
		const { design, dropped } = await designsApi.save(id, body);
		const look = design.look ?? at.look;
		changeList(client, (old) => withDesign(old, design));
		if (isOn(own)) {
			// Changes made while it was being saved stay on the page.
			const newest = now.current ?? at;
			const next = {
				...newest,
				id,
				look: newest.look === at.look ? look : newest.look,
				saved: look,
			};
			show(next);
			own?.finish(restOf(next, design));
		} else {
			own?.finish();
		}
		if (place) {
			const answer = await designsApi.wear(id, [place]);
			changeList(client, (old) => ({ ...old, [PLACE_WORN[place]]: id }));
			spread(answer.equipped);
		} else if (placesOf(list, id).length > 0) {
			const worn = { id, look };
			spread({
				...equipped,
				own: list?.worn === id ? worn : equipped.own,
				siteOwn: list?.wornSite === id ? worn : equipped.siteOwn,
			});
		}
		toast.success(place ? PUT_ON[place] : "Your theme is saved.", {
			description: droppedLine(dropped),
		});
	};
	const saveIn = async (place?: ThemeDesignPlace) => {
		const at = now.current;
		const own = keeper.current;
		if (at && !saving.current) {
			await alone(place ? "wear" : "save", own, () => send(at, own, place));
		}
	};

	/** The normal look again in `place`. */
	const takeOff = async (place: ThemeDesignPlace) => {
		if (saving.current) {
			return;
		}
		setBusy("wear");
		try {
			const answer = await designsApi.takeOff(place);
			changeList(client, (old) => ({ ...old, [PLACE_WORN[place]]: null }));
			spread(answer.equipped);
			toast.success(TAKEN_OFF[place]);
		} catch (error) {
			toast.error(errorMessage(error));
		}
		setBusy(null);
	};

	/** Back to the saved look, once the server dropped the changes. */
	const revert = async () => {
		const at = now.current;
		if (!at?.saved || saving.current) {
			return;
		}
		const { id, saved } = at;
		if (!(plus && id)) {
			change({ look: saved });
			return;
		}
		const own = keeper.current;
		await alone("change", own, async () => {
			await own?.settle(bodyOf(at));
			const design = await designsApi.revert(id);
			changeList(client, (old) => withDesign(old, design));
			const newest = now.current;
			if (!(newest && isOn(own))) {
				own?.finish();
				return;
			}
			// Changes made while it was under way stay on the page.
			const back = newest.look === at.look;
			if (back) {
				note(at.look);
			}
			const next = back ? { ...newest, look: saved } : newest;
			show(next);
			own?.finish(restOf(next, design));
		});
	};

	const rename = (design: Working, name: string) => {
		const clean = name.trim();
		if (!clean || clean === design.name) {
			return;
		}
		if (design.id === now.current?.id) {
			change({ name: clean });
			return;
		}
		if (design.id) {
			drafts.keepOther(design.id, { look: design.look, name: clean });
		}
	};

	const openNext = (gone: string | null) => {
		const next = list && lastUsed(withoutDesign(list, gone));
		const kept = next && workingOf(next);
		return kept ? open(kept) : startNew();
	};

	/** Deletes a design for good; the next one takes its place on the page. */
	const remove = async (id: string | null) => {
		if (saving.current) {
			return;
		}
		// Only the design on the page can be without an id. It may get one while
		// its first request is under way: that is the design to delete.
		const here = id === null || now.current?.id === id;
		const own = here ? keeper.current : keeperOf(id);
		let gone = id;
		const done = await alone("change", own, async () => {
			gone = (await own?.settle()) ?? id ?? now.current?.id ?? null;
			if (gone) {
				await designsApi.remove(gone);
			}
			drop(own);
		});
		if (!done) {
			return;
		}
		// Its draft on this device would bring it back.
		if (!plus && (here || readLocalDraft(owner)?.id === gone)) {
			writeLocalDraft(owner, null);
		}
		changeList(client, (old) => withoutDesign(old, gone));
		const wornIn = placesOf(list, gone);
		if (wornIn.length > 0) {
			spread(
				wornIn.reduce(
					(rest, place) => wearFlair(rest, PLACE_KIND[place], null),
					equipped
				)
			);
		}
		if (here && isOn(own)) {
			openNext(gone);
		}
	};

	const unsent = left.filter(({ id }) => id === null).length;
	const count =
		(list?.designs.length ?? 0) + unsent + (working?.id === null ? 1 : 0);
	return {
		busy,
		change,
		copy,
		/** The member's saved designs, and whether another one fits. */
		designs: withLeft(list?.designs ?? [], left),
		/** Designs are kept, but Titan+ ended: nothing is saved or worn. */
		ended: list !== undefined && !plus && list.designs.length > 0,
		equipped,
		failed: query.isError || mine.isError,
		full: list !== undefined && count >= list.limit,
		go,
		/** For an answer that comes later: its look goes to this design only. */
		hold,
		limit: list?.limit ?? 5,
		me: me.data ?? null,
		open: (design: ThemeDesign) => {
			const next = workingOf(design);
			if (next) {
				open(next);
			}
		},
		owned,
		plus,
		remove,
		rename,
		retry: () => {
			query.refetch();
			mine.refetch();
		},
		revert,
		save: () => saveIn(),
		setLook,
		startFrom,
		startNew,
		state,
		/** New designs that are not on the page and not on the server yet. */
		unsent,
		/** Whether there is a step to undo or redo. */
		ways,
		working,
		/** Puts the design on the page on in a place, saved first, or off again. */
		wear: (place: ThemeDesignPlace, on: boolean) =>
			on ? saveIn(place) : takeOff(place),
		worn: list?.worn ?? null,
		wornSite: list?.wornSite ?? null,
	};
}

export type Designer = ReturnType<typeof useDesigner>;
