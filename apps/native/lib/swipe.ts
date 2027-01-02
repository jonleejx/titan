/** A shorter way is not meant as a swipe (points). */
const FAR = 56;

/**
 * The tab a swipe of `x` points to the side goes to: to the left is the next
 * one. Undefined: there is none on that side, or it was too short.
 */
export function swipedTo<T>(
	tabs: readonly T[],
	open: T,
	x: number
): T | undefined {
	const at = tabs.indexOf(open);
	if (at < 0 || Math.abs(x) < FAR) {
		return;
	}
	return tabs[x < 0 ? at + 1 : at - 1];
}
