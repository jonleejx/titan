"use client";

// The tiles of the inventory grid. Past its first page they stand in blocks: a
// block off the screen is not laid out or painted, and one in which nothing
// changed is not rendered again. With thousands of items each new page, letter
// of the search and filter took seconds on a phone (#1459). A long list that
// makes room for another one is taken apart in parts, for the same reason.
import {
	memo,
	type RefObject,
	useCallback,
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
import { FILL_GRID, ItemGrid } from "@/components/items/item-tile";
import { itemPreviewHandle } from "@/components/items/preview/handle";
import { InventoryTile } from "./inventory-tile";
import {
	blockHeight,
	cutTiles,
	type GridShape,
	isLongGrid,
	nextLists,
	type ShownLists,
} from "./tile-blocks";
import type { InventoryOwner, InventoryRow } from "./types";
import { rowsOf } from "./use-item-pages";

/** Tiles above the fold get eager, high-priority images. */
const PRIORITY_TILES = 4;
/** A window that is being resized: the blocks wait for its last width. */
const RESIZED_MS = 200;
/** Between two blocks of a list that is taken apart: time to answer a tap. */
const GONE_MS = 30;

/** One page of the list, as the server answered it. */
interface ItemsPage {
	items: readonly InventoryRow[];
}

interface TilesProps {
	/** The list made room for another one: its tiles are not drawn again. */
	gone: boolean;
	/** One tile per item, with how many there are. */
	grouped: boolean;
	items: readonly InventoryRow[];
	/** Items being sold or deleted by a click, or just gone that way. */
	leaving: ReadonlySet<string>;
	/** The same function on every render (`useSteadyHandler`). */
	onPick: (row: InventoryRow) => void;
	owner: InventoryOwner | undefined;
	/** "Show in inventory": this item is marked. */
	shownId: string;
}

/** True when the tiles would look and do the same as before. */
const isSame = (was: TilesProps, now: TilesProps): boolean =>
	now.gone ||
	(was.grouped === now.grouped &&
		was.onPick === now.onPick &&
		was.owner?.isOwner === now.owner?.isOwner &&
		was.items.length === now.items.length &&
		now.items.every(
			(row, index) =>
				row === was.items[index] &&
				was.leaving.has(row.id) === now.leaving.has(row.id) &&
				(row.id === was.shownId) === (row.id === now.shownId)
		));

function Tiles({
	grouped,
	items,
	leaving,
	onPick,
	owner,
	priority,
	shownId,
}: Omit<TilesProps, "gone"> & { priority: number }) {
	return items.map((row, index) => (
		<InventoryTile
			grouped={grouped}
			key={row.id}
			leaving={leaving.has(row.id)}
			onPick={onPick}
			owner={owner}
			priority={index < priority}
			row={row}
			selected={row.id === shownId}
		/>
	));
}

/** The first page: its first pictures come before all others. */
const FirstTiles = memo(
	({ gone: _gone, ...props }: TilesProps) => (
		<Tiles {...props} priority={PRIORITY_TILES} />
	),
	isSame
);
FirstTiles.displayName = "FirstTiles";

/** A block of whole rows, as wide as the grid and with the same columns. */
const TileBlock = memo(
	({ gone: _gone, height, ...props }: TilesProps & { height: number }) => (
		<div
			className={`col-span-full gap-1.5 [content-visibility:auto] [overflow-clip-margin:0.75rem] sm:gap-2 ${FILL_GRID}`}
			// Not `contain-intrinsic-size`: with `content-visibility: auto` browsers
			// prefer the height from before, also after a resize.
			style={{ height }}
		>
			<Tiles {...props} priority={0} />
		</div>
	),
	(was, now) => was.height === now.height && isSame(was, now)
);
TileBlock.displayName = "TileBlock";

/** The grid as it is laid out now; null while it is not on the page. */
function shapeOf(grid: HTMLElement): GridShape | null {
	if (grid.clientWidth === 0) {
		return null;
	}
	const { columnGap, gridTemplateColumns } = getComputedStyle(grid);
	const columns = gridTemplateColumns.split(" ");
	const side = Number.parseFloat(columns[0] ?? "");
	return side > 0
		? { columns: columns.length, gap: Number.parseFloat(columnGap) || 0, side }
		: null;
}

/**
 * The shape of the grid in `ref`, once it is a long one: reading it makes the
 * browser lay the page out, which the first load does not need.
 */
function useGridShape(
	ref: RefObject<HTMLDivElement | null>,
	long: boolean
): GridShape | null {
	const [shape, setShape] = useState<GridShape | null>(null);
	useLayoutEffect(() => {
		const grid = ref.current;
		if (!(grid && long)) {
			return;
		}
		const measure = () => {
			const now = shapeOf(grid);
			setShape((was) =>
				now === null ||
				(was?.columns === now.columns &&
					was.gap === now.gap &&
					was.side === now.side)
					? was
					: now
			);
		};
		measure();
		if (typeof ResizeObserver === "undefined") {
			return;
		}
		let width = grid.clientWidth;
		let timer = 0;
		// The grid also grows with every page: only its width counts.
		const observer = new ResizeObserver(() => {
			if (grid.clientWidth !== width) {
				width = grid.clientWidth;
				window.clearTimeout(timer);
				timer = window.setTimeout(measure, RESIZED_MS);
			}
		});
		observer.observe(grid);
		return () => {
			window.clearTimeout(timer);
			observer.disconnect();
		};
	}, [long, ref]);
	return shape;
}

/**
 * Takes the grid of a list that is `gone` apart, and says how many of its
 * `count` blocks are left. React removes a part of the page in one go, in which
 * the browser answers nothing: two seconds for 3000 tiles on a slow phone. So
 * the grid leaves the page at once, and its tiles go a block at a time. Off the
 * page, as each change on it is a new look for all of it.
 */
function useTakenApart(
	ref: RefObject<HTMLDivElement | null>,
	gone: boolean,
	count: number,
	onGone: () => void
): number {
	const [taken, setTaken] = useState(0);
	useLayoutEffect(() => {
		const grid = ref.current;
		if (!(gone && grid)) {
			return;
		}
		// The card of an item goes with its picture (item-hover.tsx), which would
		// now be seconds later.
		if (itemPreviewHandle.isOpen && grid.querySelector("[data-popup-open]")) {
			itemPreviewHandle.close();
		}
		// Safe for React: it still finds the tiles in their grid, and removes the
		// element around the grid itself.
		grid.remove();
	}, [gone, ref]);
	useEffect(() => {
		if (!gone) {
			return;
		}
		const timer = window.setTimeout(() => {
			if (taken < count) {
				setTaken(taken + 1);
			} else {
				onGone();
			}
		}, GONE_MS);
		return () => window.clearTimeout(timer);
	}, [count, gone, onGone, taken]);
	return count - taken;
}

/** The grid of one list; nothing while it has no items. */
function TileGrid({
	id,
	onGone,
	pages,
	...props
}: Omit<TilesProps, "items"> & {
	id: number;
	/** The last tiles of the list that was `gone` can go. */
	onGone: (id: number) => void;
	pages: readonly ItemsPage[] | undefined;
}) {
	const grid = useRef<HTMLDivElement>(null);
	const items = rowsOf(pages);
	const shape = useGridShape(grid, isLongGrid(items.length));
	// Before the grid is measured, its first page: one column cuts there.
	const { blocks, first } = cutTiles(items, shape?.columns ?? 1);
	const finish = useCallback(() => onGone(id), [id, onGone]);
	const left = useTakenApart(grid, props.gone, blocks.length, finish);
	if (items.length === 0) {
		return null;
	}
	return (
		// Stays in its place when the grid in it is taken off the page.
		<div>
			<ItemGrid fill ref={grid}>
				<FirstTiles {...props} items={first} />
				{shape
					? blocks.slice(0, left).map((block, index) => (
							<TileBlock
								{...props}
								height={blockHeight(block.length, shape)}
								items={block}
								// biome-ignore lint/suspicious/noArrayIndexKey: a block is its place in the grid; its tiles have keys of their own
								key={index}
							/>
						))
					: null}
			</ItemGrid>
		</div>
	);
}

/** The items of `pages`; nothing while there are none. */
export function InventoryTiles({
	list,
	pages,
	...props
}: Omit<TilesProps, "gone" | "items"> & {
	/** Names the search and filter that `pages` are of. */
	list: string;
	/** The query's own, the same array until it has other ones. */
	pages: readonly ItemsPage[] | undefined;
}) {
	const [lists, setLists] = useState<ShownLists<ItemsPage>>({
		gone: [],
		shown: { id: 0, list, pages },
	});
	if (lists.shown.list !== list || lists.shown.pages !== pages) {
		setLists(nextLists(lists, list, pages));
	}
	const drop = useCallback(
		(id: number) =>
			setLists((now) => ({
				...now,
				gone: now.gone.filter((old) => old.id !== id),
			})),
		[]
	);
	return [lists.shown, ...lists.gone].map((one) => (
		<TileGrid
			{...props}
			gone={one !== lists.shown}
			id={one.id}
			key={one.id}
			onGone={drop}
			pages={one.pages}
		/>
	));
}
