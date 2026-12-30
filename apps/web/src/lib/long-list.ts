import { isLite } from "@/lib/a11y";

/** The cards that low performance mode always draws (`lite.css`). */
const DRAWN = 12;

/**
 * The `ref` of a long list of cards (`data-long-list="cards"`). Low
 * performance mode doesn't draw the cards off the screen and needs a height
 * for them. This gives it the height of the list's own first cards: with one
 * guess for every list, the page was far too short when you came back to it,
 * and Back ended at the wrong card (#5979).
 */
export function longList(list: HTMLElement | null) {
	if (!(list && isLite())) {
		return;
	}
	const heights = Array.from(list.children)
		.slice(0, DRAWN)
		.map((card) => (card instanceof HTMLElement ? card.offsetHeight : 0))
		.filter((height) => height > 0);
	if (heights.length > 0) {
		const sum = heights.reduce((total, height) => total + height, 0);
		list.style.setProperty(
			"--long-card",
			`${Math.round(sum / heights.length)}px`
		);
	}
}
