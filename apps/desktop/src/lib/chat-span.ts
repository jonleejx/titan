// Reads the loaded part of a channel again, for what changed in it while live
// updates were away: lines that were deleted (#6209) or can be shown now.
import type { MessagesResponse } from "@hype/contracts/chat";

import { laterId } from "./chat";
import { readGap } from "./chat-stream";

const OBJECT_ID = /^[0-9a-f]{24}$/iu;

/** The id right before `id`, so that a read after it starts with `id`. */
export function idBefore(id: string): string {
	const value = OBJECT_ID.test(id) ? BigInt(`0x${id}`) : BigInt(0);
	return value > BigInt(0)
		? (value - BigInt(1)).toString(16).padStart(24, "0")
		: id;
}

/**
 * Lines of `shown` that titan.tf no longer has, by one page read after `after`.
 * Nothing is said about lines past the end of the page, and `shown` has to be
 * from before the page was asked for: a line may come in while it is read.
 */
export function goneLines(
	shown: readonly string[],
	after: string,
	{
		cursor,
		hasMore,
		items,
	}: Pick<MessagesResponse, "cursor" | "hasMore" | "items">
): ReadonlySet<string> {
	if (hasMore && !cursor.after) {
		return new Set();
	}
	const end = hasMore ? cursor.after : null;
	const there = new Set(items.map((item) => item.id));
	return new Set(
		shown.filter(
			(id) => id > after && (end === null || id <= end) && !there.has(id)
		)
	);
}

type Page = MessagesResponse & { gone: ReadonlySet<string> };

/** Reads from the line `oldest` up to the newest one shown, page by page. */
export function readSpan({
	apply,
	oldest,
	read,
	shown,
	stopped,
}: {
	apply: (page: Page) => void;
	oldest: string;
	read: (after: string) => Promise<MessagesResponse>;
	/** The ids on screen now. */
	shown: () => readonly string[];
	stopped: () => boolean;
}): Promise<void> {
	const newest = shown().reduce<string | null>(laterId, null) ?? oldest;
	return readGap<Page>({
		after: idBefore(oldest),
		apply,
		read: async (from) => {
			const after = from ?? oldest;
			const before = shown();
			const data = await read(after);
			const end = data.cursor.after;
			return {
				...data,
				gone: goneLines(before, after, data),
				// What comes after the newest line is read elsewhere.
				hasMore: data.hasMore && end !== null && end < newest,
			};
		},
		stopped,
	});
}
