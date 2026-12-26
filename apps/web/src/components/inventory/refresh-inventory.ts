import type { Query, QueryClient } from "@tanstack/react-query";

import { INVENTORY_QUERIES_KEY } from "@/lib/live/query-keys";

/** The parts of the inventory key that hold one copy, with its id next. */
const COPY_KEYS: ReadonlySet<unknown> = new Set(["item", "item-text"]);

/** Copies being opened or already used up, for each page's store of answers. */
const held = new WeakMap<QueryClient, Set<string>>();

/**
 * Runs an opening of the copies `ids` (chests, eggs). A finished opening
 * refreshes the inventory from two places, the page that asked and the bulk
 * jobs host, and the host can hear of it before the answer is here. So these
 * copies are left alone from the press on (#2199). `usedOf` says which ones
 * are used up; null when that is not known yet. The others are free again.
 */
export async function whileOpening<T>(
	client: QueryClient,
	ids: readonly string[],
	run: () => Promise<T>,
	usedOf: (answer: T) => readonly string[] | null
): Promise<T> {
	const copies = held.get(client) ?? new Set<string>();
	held.set(client, copies);
	const settle = (used: readonly string[]) => {
		for (const id of ids) {
			copies.delete(id);
		}
		for (const id of used) {
			copies.add(id);
		}
	};
	settle(ids);
	try {
		const answer = await run();
		settle(usedOf(answer) ?? ids);
		return answer;
	} catch (error) {
		settle([]);
		throw error;
	}
}

/**
 * Reads every inventory list on the page again. `gone`: copies that were just
 * sold, deleted, used up or given away. A window can still be closing on one,
 * so what that shows (the copy, its upgrades, its wrap) is only marked as old:
 * read now, each of them would be "not found" (#2199). Copies of an opening
 * (`whileOpening`) are left out by themselves.
 */
export function refreshInventory(
	client: QueryClient,
	...gone: string[]
): Promise<void> {
	const left = new Set([...gone, ...(held.get(client) ?? [])]);
	const isGone = ({ queryKey }: Query) =>
		COPY_KEYS.has(queryKey[1]) && left.has(String(queryKey[2]));
	client
		.invalidateQueries({
			predicate: isGone,
			queryKey: INVENTORY_QUERIES_KEY,
			refetchType: "none",
		})
		.catch(() => undefined);
	return client.invalidateQueries({
		predicate: (query) => !isGone(query),
		queryKey: INVENTORY_QUERIES_KEY,
	});
}
