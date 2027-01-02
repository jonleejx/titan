/*
 * Where the drawers of a phone stop (lib/drawer-pull.ts). Each opens at half
 * the visible screen at most, and one with more to show can be pulled up to
 * nearly all of it (#6965). With the keyboard up it takes the room left above
 * the keyboard, so the field typed in stays in view. Plain numbers, so the
 * rules are unit-tested without a browser.
 */

export type SheetStop = "half" | "full";

export interface SheetHeights {
	full: number;
	half: number;
}

/** Room left above a drawer pulled all the way up, so the page still shows (px). */
export const SHEET_TOP_GAP = 40;
/** The height it opens at, as a share of the visible screen: at most half. */
const HALF_SHARE = 0.5;
/** How far ahead a release is projected, per px/ms of speed (ms). */
const PROJECT_MS = 180;
/** A flick down at least this fast (px/ms) from the half stop closes it. */
export const SHEET_CLOSE_SPEED = 0.55;
/** Let go below this share of the half stop, it closes. */
const CLOSE_SHARE = 0.6;

/**
 * The most a drawer takes at each stop, on a visible screen `viewport` px tall
 * with `free` px kept clear over and under the drawer.
 */
export function sheetHeights(viewport: number, free = 0): SheetHeights {
	const full = sheetTypingHeight(viewport - free);
	return { full, half: Math.min(full, Math.round(viewport * HALF_SHARE)) };
}

/** The sheet's height while the keyboard is up: the room above it, less the gap. */
export function sheetTypingHeight(viewport: number): number {
	return Math.max(0, Math.round(viewport - SHEET_TOP_GAP));
}

/**
 * Where a sheet let go at `height` px (its visible part) settles. `speed`
 * is the finger's speed at release in px/ms, positive while moving down.
 */
export function settleSheet(
	height: number,
	speed: number,
	{ full, half }: SheetHeights
): SheetStop | "closed" {
	if (speed > SHEET_CLOSE_SPEED && height <= half + 8) {
		return "closed";
	}
	const projected = height - speed * PROJECT_MS;
	if (projected < half * CLOSE_SHARE) {
		return "closed";
	}
	// One with nothing more to show has one stop, and that is half.
	return full <= half || projected < (half + full) / 2 ? "half" : "full";
}

/**
 * The sheet's height and downward shift for a drag that would show
 * `visible` px of it: it grows between the stops, slides down below the
 * half stop, and only gives a little past the full one.
 */
export function placeSheet(
	visible: number,
	{ full, half }: SheetHeights
): { height: number; shift: number } {
	if (visible > full) {
		return { height: full + (visible - full) / 5, shift: 0 };
	}
	if (visible >= half) {
		return { height: visible, shift: 0 };
	}
	return { height: half, shift: half - Math.max(0, visible) };
}
