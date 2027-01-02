/** The lit one: a link to this page, or the open tab of a tab list. */
const LIT = '[aria-current="page"], [role="tab"][aria-selected="true"]';
const SLIDING = "[data-sliding]";

/** The widest fade at an edge of the bar, in px (scroll-fade.css). */
const EDGE_FADE = 32;

/**
 * A bar wider than its box scrolls sideways (phones): the lit tab of `el` is
 * scrolled into view (sideways only; the page itself never moves), also when
 * it only sits under the fade of an edge. The observer hands over both places
 * after the browser's own layout: asked for here, on a page that still draws,
 * they made it lay out everything one more time (#1459). Returns what stops it.
 */
export function showLitTab(el: HTMLElement | null): (() => void) | undefined {
	const lit = el?.querySelector(LIT);
	if (!(el && lit) || typeof IntersectionObserver === "undefined") {
		return;
	}
	const observer = new IntersectionObserver(
		([seen]) => {
			observer.disconnect();
			const box = seen?.rootBounds;
			const tab = seen?.boundingClientRect;
			// Tabs that slide take the bar along themselves (tab-slide.ts).
			if (el.matches(SLIDING) || el.querySelector(SLIDING)) {
				return;
			}
			if (
				box &&
				tab &&
				(tab.left < box.left + EDGE_FADE || tab.right > box.right - EDGE_FADE)
			) {
				el.scrollLeft += tab.left - box.left - (box.width - tab.width) / 2;
			}
		},
		{ root: el }
	);
	observer.observe(lit);
	return () => observer.disconnect();
}
