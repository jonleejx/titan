/** Room under the bar for what floats in the corner, with a gap around it. */
const CORNER_ROOM = 60;

/**
 * The `ref` of a bar that a page keeps at the bottom (`data-bottom-bar`): says
 * how tall it is, so what floats in the corner stands above it (corner.css).
 * Where the page has scrolled the bar higher than that, the corner is free and
 * they go back down: held above its usual place, they would lie on the bar.
 * The value then takes away the 0.5rem that corner.css adds.
 */
export function measureBottomBar(bar: HTMLDivElement) {
	const root = document.documentElement;
	let said = "";
	const measure = () => {
		const under = root.clientHeight - bar.getBoundingClientRect().bottom;
		const kept = Number.parseFloat(getComputedStyle(bar).bottom) || 0;
		const next =
			under > kept + CORNER_ROOM ? "-0.5rem" : `${bar.offsetHeight}px`;
		if (next !== said) {
			said = next;
			root.style.setProperty("--bottom-bar", next);
		}
	};
	const watch = new ResizeObserver(measure);
	watch.observe(bar);
	watch.observe(document.body);
	window.addEventListener("scroll", measure, { passive: true });
	window.addEventListener("resize", measure);
	return () => {
		watch.disconnect();
		window.removeEventListener("scroll", measure);
		window.removeEventListener("resize", measure);
		root.style.removeProperty("--bottom-bar");
	};
}
