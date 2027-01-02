"use client";

import { useCallback, useRef, useState } from "react";
import type { Entry } from "@/components/chat/message-groups";
import { useAccountKey } from "@/hooks/use-account-value";
import { CHAT_READS, channelReadMark, markRead } from "./chat-reads";
import {
	anchorOf,
	fromOthers,
	newestAt,
	type UnreadAnchor,
	unreadSince,
	withoutGone,
} from "./unread";

const NONE: ReadonlySet<string> = new Set();

/** True when the user is not looking at the page. */
export const isAway = () => document.hidden || !document.hasFocus();

/**
 * The unread side of one open channel: where the blue "New messages"
 * divider sits and how many messages from others came in unseen (the jump
 * button's count).
 *
 * A message from someone else is unread when it arrives while the viewer is
 * not reading: the page is hidden or not focused, the list is scrolled up or
 * folded to the corner chat's pill, or the page was just shown again and the
 * catch-up read is still filling the gap. The divider goes above the first
 * unread message and stays where it is once read; the next unread batch moves
 * it. Read up to the bottom, the channel's mark (chat-reads.ts) moves on, so
 * opening the channel later puts the divider above what came in since.
 */
export function useUnread(
	channelId: string,
	atBottom: () => boolean,
	folded: boolean
) {
	const marksKey = useAccountKey(CHAT_READS);
	const [anchor, setAnchor] = useState<UnreadAnchor | null>(null);
	/** Ids of the messages that came in unseen. */
	const [unseen, setUnseen] = useState(NONE);
	/** True from showing the page again until its catch-up read is in. */
	const [returning, setReturning] = useState(false);
	const anchorRef = useRef<UnreadAnchor | null>(null);
	/** The divider's batch was read: the next unread batch moves it. */
	const caughtUp = useRef<boolean>(true);
	/** Left the page; cleared once the return's catch-up read is in. */
	const away = useRef<boolean>(false);
	/** The page was hidden (not just unfocused) since the user left. */
	const wasHidden = useRef<boolean>(false);
	/**
	 * Bring the divider into view instead of following the newest line: set
	 * for what came in while the page was hidden or the chat folded, and on
	 * opening the channel.
	 * The view clears it once it scrolled there.
	 */
	const showDivider = useRef<boolean>(false);
	const newest = useRef<string | null>(null);
	const atBottomRef = useRef(atBottom);
	atBottomRef.current = atBottom;
	const foldedRef = useRef<boolean>(folded);
	foldedRef.current = folded;

	const place = useCallback((next: UnreadAnchor | null) => {
		anchorRef.current = next;
		setAnchor(next);
	}, []);

	const reading = useCallback(
		() =>
			!(away.current || foldedRef.current || isAway()) && atBottomRef.current(),
		[]
	);

	/** The viewer has the newest line in view: everything is read. */
	const markSeen = useCallback(() => {
		if (!reading()) {
			return;
		}
		caughtUp.current = true;
		showDivider.current = false;
		setUnseen(NONE);
		if (newest.current) {
			markRead(marksKey, channelId, newest.current);
		}
	}, [channelId, marksKey, reading]);

	/** The channel's first load is in (time order). */
	const opened = useCallback(
		(entries: readonly Entry[]) => {
			newest.current = newestAt(entries, null);
			const unread = unreadSince(entries, channelReadMark(marksKey, channelId));
			const [first] = unread;
			if (first) {
				place(anchorOf(first));
				setUnseen(new Set(unread.map((m) => m.id)));
				caughtUp.current = false;
				showDivider.current = true;
			}
		},
		[channelId, marksKey, place]
	);

	/** New lines came in (time order). */
	const arrived = useCallback(
		(fresh: readonly Entry[]) => {
			newest.current = newestAt(fresh, newest.current);
			const others = fromOthers(fresh);
			const [first] = others;
			if (!first) {
				return;
			}
			if (reading()) {
				markSeen();
				return;
			}
			setUnseen((ids) => new Set([...ids, ...others.map((m) => m.id)]));
			if (caughtUp.current || !anchorRef.current) {
				caughtUp.current = false;
				place(anchorOf(first));
			}
			if (document.hidden || wasHidden.current || foldedRef.current) {
				showDivider.current = true;
			}
		},
		[markSeen, place, reading]
	);

	/** Messages left the channel (deleted, or a block): nobody can read them. */
	const removed = useCallback(
		(gone: ReadonlySet<string>) => setUnseen((ids) => withoutGone(ids, gone)),
		[]
	);

	/** The viewer sent a message: they are caught up, the divider goes. */
	const dismiss = useCallback(() => {
		caughtUp.current = true;
		showDivider.current = false;
		place(null);
		setUnseen(NONE);
		if (newest.current) {
			markRead(marksKey, channelId, newest.current);
		}
	}, [channelId, marksKey, place]);

	/** The page was hidden or lost focus. */
	const leave = useCallback(() => {
		if (isAway()) {
			away.current = true;
			wasHidden.current ||= document.hidden;
		}
	}, []);

	/**
	 * The page is shown and focused again: what `catchUp` reads in counts as
	 * unread; reading starts again once it is in.
	 */
	const back = useCallback((catchUp: () => Promise<void>) => {
		if (isAway()) {
			return;
		}
		setReturning(true);
		catchUp().finally(() => {
			if (!isAway()) {
				away.current = false;
				wasHidden.current = false;
			}
			setReturning(false);
		});
	}, []);

	return {
		anchor,
		arrived,
		count: unseen.size,
		dismiss,
		leave,
		markSeen,
		opened,
		removed,
		returning,
		back,
		showDivider,
	};
}
