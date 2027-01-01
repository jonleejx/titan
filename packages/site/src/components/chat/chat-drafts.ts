"use client";

// What a player typed in a chat and has not sent yet, per chat. The message
// box is mounted anew for every chat, so its text lives here: going to another
// chat and back keeps it. Only in this page's memory, never in the browser's
// storage: it can be a private message.
import { useCallback, useSyncExternalStore } from "react";

import { createAttemptKeys } from "@/lib/attempt-keys";

/** A player picked from the @ list, and what the box says for them. */
export interface PickedPlayer {
	steamId: string;
	text: string;
}

export interface ChatDraft {
	/**
	 * Everyone picked for this message: the server still decides who the names
	 * mean, a pick only settles which of two players with one name it is.
	 */
	players: readonly PickedPlayer[];
	text: string;
}

export const EMPTY_DRAFT: ChatDraft = { players: [], text: "" };

const drafts = new Map<string, ChatDraft>();
const listeners = new Set<() => void>();
const changed = () => {
	for (const listener of listeners) {
		listener();
	}
};

/** One player's box in one chat: who signs in next does not see their text. */
export const draftKey = (userId: string | undefined, chat: string) =>
	`${userId ?? ""}:${chat}`;

export const readDraft = (key: string): ChatDraft =>
	drafts.get(key) ?? EMPTY_DRAFT;

export function writeDraft(key: string, draft: ChatDraft) {
	if (draft.text) {
		drafts.set(key, draft);
	} else {
		drafts.delete(key);
	}
	changed();
}

/** A message that was not sent: back in its box, unless newer text stands there. */
export function returnDraft(key: string, unsent: ChatDraft) {
	const now = readDraft(key);
	writeDraft(key, {
		players: [...unsent.players, ...now.players],
		text: now.text || unsent.text,
	});
}

/** A message as it goes out. */
interface Line {
	mentions: readonly string[];
	text: string;
}

/**
 * The keys of messages whose answer never came. They live as long as the text
 * that comes back into the box: sent again, also after a look at another chat,
 * a message that did arrive is not there twice (#5314).
 */
const lines = createAttemptKeys();

/** A message on its way, or one whose answer never came. */
export interface OpenLine {
	idempotencyKey: string;
	line: Line;
	/** Everyone picked for it, for the box it comes back to. */
	players: readonly PickedPlayer[];
}

const open = new Map<string, OpenLine>();

const closeLine = (key: string) => {
	if (open.delete(key)) {
		changed();
	}
};

export async function sendLine(
	key: string,
	line: Line,
	send: (idempotencyKey: string) => Promise<unknown>,
	players: readonly PickedPlayer[] = []
): Promise<void> {
	const idempotencyKey = lines.keyFor(key, line);
	open.set(key, { idempotencyKey, line, players });
	changed();
	try {
		await send(idempotencyKey);
		lines.done(key);
		closeLine(key);
	} catch (error) {
		if (lines.settle(key, error)) {
			closeLine(key);
		}
		throw error;
	}
}

/** The player emptied the box: the same words typed anew are a new message. */
export const forgetLine = (key: string) => {
	lines.done(key);
	closeLine(key);
};

/** Runs `listener` each time a draft changes, until the answer is called. */
export function watchDrafts(listener: () => void) {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
}

/** Every draft, for the launcher: its window can go and come back. */
export const allDrafts = (): [string, ChatDraft][] => [...drafts];

/** Drafts of the window that went; text typed since then is newer. */
export function putDrafts(saved: readonly (readonly [string, ChatDraft])[]) {
	for (const [key, draft] of saved) {
		if (!drafts.has(key)) {
			writeDraft(key, draft);
		}
	}
}

/** Every message without an answer, for the launcher, as `allDrafts`. */
export const openLines = (): [string, OpenLine][] => [...open];

/**
 * Messages of the window that went, after `putDrafts`: nobody heard whether
 * they arrived. Each is back in its box, unless newer text stands there, and
 * goes out with the key it had.
 */
export function putLines(saved: readonly (readonly [string, OpenLine])[]) {
	for (const [key, message] of saved) {
		if (open.has(key)) {
			continue;
		}
		const { idempotencyKey, line, players } = message;
		open.set(key, message);
		lines.resume(key, line, idempotencyKey);
		if (!drafts.has(key)) {
			writeDraft(key, { players, text: line.text });
		}
	}
}

const noDraft = () => EMPTY_DRAFT;

/** The draft of one chat, and the way to change it. */
export function useChatDraft(key: string) {
	const draft = useSyncExternalStore(
		watchDrafts,
		() => readDraft(key),
		noDraft
	);
	const setDraft = useCallback(
		(next: ChatDraft) => writeDraft(key, next),
		[key]
	);
	return [draft, setDraft] as const;
}
