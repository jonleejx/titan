// How a long inventory grid is cut up (inventory-tiles.tsx, #1459).
import { INVENTORY_FIRST_PAGE } from "./constants";

/** The tiles that always stand in the grid itself: the first page. */
const FIRST = INVENTORY_FIRST_PAGE.limit;
/** About this many tiles are in a block: a screen of a phone, or less. */
const BLOCK = 60;

/** The grid as the browser laid it out, in CSS pixels. */
export interface GridShape {
	columns: number;
	gap: number;
	/** The side of one square tile. */
	side: number;
}

/** True when a grid of `count` tiles has more than its first page. */
export const isLongGrid = (count: number) => count > FIRST;

/**
 * The first page and the tiles that fill its last row, then the rest in blocks
 * of whole rows. Only the last block can be short, so no gap shows between two
 * of them, and a tile stays where it is when more of them come.
 */
export function cutTiles<T>(items: readonly T[], columns: number) {
	const start = Math.ceil(FIRST / columns) * columns;
	const size = Math.ceil(BLOCK / columns) * columns;
	const blocks: T[][] = [];
	for (let at = start; at < items.length; at += size) {
		blocks.push(items.slice(at, at + size));
	}
	return { blocks, first: items.slice(0, start) };
}

/** How high a block of `count` tiles is. */
export const blockHeight = (
	count: number,
	{ columns, gap, side }: GridShape
): number => Math.ceil(count / columns) * (side + gap) - gap;

/** The pages of one search and filter, as a grid of its own. */
export interface PageList<Page> {
	id: number;
	/** What is listed: another search or filter is another list. */
	list: string;
	pages: readonly Page[] | undefined;
}

/** The list on the page, and long ones before it that are still taken apart. */
export interface ShownLists<Page> {
	gone: readonly PageList<Page>[];
	shown: PageList<Page>;
}

/**
 * The lists once `list` has `pages`. A list of more than one page that makes
 * room for another one goes to `gone` with its grid, and the new list starts a
 * grid of its own. A short one leaves its grid to the next.
 */
export function nextLists<Page>(
	{ gone, shown }: ShownLists<Page>,
	list: string,
	pages: readonly Page[] | undefined
): ShownLists<Page> {
	const isLeft = shown.list !== list && (shown.pages?.length ?? 0) > 1;
	return isLeft
		? { gone: [shown, ...gone], shown: { id: shown.id + 1, list, pages } }
		: { gone, shown: { id: shown.id, list, pages } };
}
