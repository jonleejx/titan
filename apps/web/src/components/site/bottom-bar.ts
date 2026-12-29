/**
 * The `ref` of a bar that a page keeps at the bottom (`data-bottom-bar`): says
 * how tall it is, so what floats in the corner stands above it (corner.css).
 */
export function measureBottomBar(bar: HTMLDivElement) {
	const { style } = document.documentElement;
	const watch = new ResizeObserver(() =>
		style.setProperty("--bottom-bar", `${bar.offsetHeight}px`)
	);
	watch.observe(bar);
	return () => {
		watch.disconnect();
		style.removeProperty("--bottom-bar");
	};
}
