/** The widest a page gets, in points: a longer line is hard to read. */
export const PAGE_WIDTH = 672;

/**
 * Space on each side of a page. None on a phone; on a tablet it keeps the
 * page at `PAGE_WIDTH` in the middle, as the website does.
 */
export const sideSpace = (windowWidth: number) =>
	Math.max(0, Math.floor((windowWidth - PAGE_WIDTH) / 2));
