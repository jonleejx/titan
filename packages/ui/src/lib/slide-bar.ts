import { litOf } from "./slide-content";

/*
 * The mark on the active tab while the content slides (tab-slide.ts): it goes
 * along to the place and the width of the next tab, and a bar that scrolls
 * sideways goes along with it. Places are measured, so tabs have any width.
 *
 * The mark is the bar's `[data-tab-mark]`, absolute at the bar's left end. The
 * number says how much narrower than its tab it is on each side.
 */

const px = (value: number) => `${value}px`;
export const mix = (from: number, to: number, share: number) =>
	from + (to - from) * share;

/** How the mark looks, as styles. */
export type Look = Record<"translate" | "width", string>;
interface Place {
	left: number;
	width: number;
}

export const markOf = (bar: Element) =>
	bar.querySelector<HTMLElement>("[data-tab-mark]");

function placeOf(bar: HTMLElement, tab: Element): Place {
	const less = Number(markOf(bar)?.dataset.tabMark) || 0;
	const at = tab.getBoundingClientRect();
	const edge = bar.getBoundingClientRect().left + bar.clientLeft;
	return {
		left: at.left - edge + bar.scrollLeft + less,
		width: at.width - less * 2,
	};
}

/**
 * The mark on its way from the lit tab to `goal`, `share` (0 to 1) of it done.
 * Without a goal there is no tab on that side: the mark is pressed against the
 * end of the bar, the left one when `dir` is -1.
 */
export function lookAt(
	bar: HTMLElement,
	goal: HTMLElement | null,
	share: number,
	dir: number
): Look | null {
	const mark = markOf(bar);
	const lit = litOf(bar);
	if (!(mark && lit)) {
		return null;
	}
	const down = getComputedStyle(mark).translate.split(" ")[1] ?? "0px";
	const look = ({ left, width }: Place) => ({
		translate: `${px(left)} ${down}`,
		width: px(width),
	});
	const here = placeOf(bar, lit);
	if (goal) {
		const there = placeOf(bar, goal);
		return look({
			left: mix(here.left, there.left, share),
			width: mix(here.width, there.width, share),
		});
	}
	const less = here.width * share;
	return look({
		left: here.left + (dir > 0 ? less : 0),
		width: here.width - less,
	});
}

/** What scrolls the bar, and how far so that `tab` is in its middle. */
export function viewOf(bar: HTMLElement, tab: Element) {
	const box = bar.closest<HTMLElement>("[data-slot=tabs-scroller]") ?? bar;
	const most = box.scrollWidth - box.clientWidth;
	if (most < 2) {
		return null;
	}
	const at = tab.getBoundingClientRect();
	const edge = box.getBoundingClientRect().left + box.clientLeft;
	const left =
		at.left - edge + box.scrollLeft - (box.clientWidth - at.width) / 2;
	return { box, left: Math.max(0, Math.min(most, left)) };
}
