/*
 * The pictures of tab-slide.ts: the old content on its way out, and the shape
 * of a page that is not here yet. They lie in a layer over the content, which
 * stays where it is while the page under it changes and scrolls.
 */

const px = (value: number) => `${value}px`;
/** Of a list this long only what is on the screen is copied. */
const LONG = 8;

/** Puts styles on elements, and gives back what they had before. */
export function createDress() {
	const before = new Map<HTMLElement, Map<string, string>>();
	return {
		off: () => {
			for (const [el, styles] of before) {
				for (const [name, value] of styles) {
					el.style.setProperty(name, value);
				}
			}
			before.clear();
		},
		wear: (el: HTMLElement, styles: Record<string, string>) => {
			const own = before.get(el) ?? new Map<string, string>();
			before.set(el, own);
			for (const [name, value] of Object.entries(styles)) {
				if (!own.has(name)) {
					own.set(name, el.style.getPropertyValue(name));
				}
				el.style.setProperty(name, value);
			}
		},
	};
}

/** The part of `stage` that is on the screen. */
function seenOf(stage: Element) {
	const box = stage.getBoundingClientRect();
	const top = Math.max(0, box.top);
	const left = Math.max(0, box.left + stage.clientLeft);
	return {
		height: Math.max(0, Math.min(window.innerHeight, box.bottom) - top),
		left,
		top,
		width: Math.min(window.innerWidth - left, stage.clientWidth),
	};
}

export interface Layer {
	el: HTMLElement;
	/** Lays it over the stage again, when that has moved. */
	pin: () => void;
	/** A sheet in it that moves, with things at their place on the screen. */
	sheet: () => HTMLElement;
}

export function createLayer(stage: HTMLElement): Layer {
	const el = document.createElement("div");
	el.className = "tab-layer";
	el.dataset.tabLayer = "";
	el.inert = true;
	el.setAttribute("aria-hidden", "true");
	stage.append(el);
	const pin = () => {
		const seen = seenOf(stage);
		Object.assign(el.style, {
			height: px(seen.height),
			left: "0",
			top: "0",
			width: px(seen.width),
		});
		const at = el.getBoundingClientRect();
		el.style.left = px(seen.left - at.left);
		el.style.top = px(seen.top - at.top);
	};
	pin();
	return {
		el,
		pin,
		sheet: () => {
			const sheet = document.createElement("div");
			sheet.className = "tab-layer-sheet";
			el.append(sheet);
			return sheet;
		},
	};
}

const isOff = ({ bottom, top }: DOMRect) =>
	bottom < 0 || top > window.innerHeight;

/** A picture of `el`: nothing in it runs, loads or belongs to a form. */
function copy(el: Element): Element {
	const twin = el.cloneNode(false) as Element;
	twin.removeAttribute("name");
	twin.removeAttribute("autoplay");
	const long = el.childElementCount > LONG;
	for (const child of el.childNodes) {
		if (!(child instanceof Element)) {
			twin.append(child.cloneNode());
		} else if (!child.matches("iframe,script,audio")) {
			const box = long ? child.getBoundingClientRect() : null;
			if (box && isOff(box) && child instanceof HTMLElement) {
				const gap = child.cloneNode(false) as HTMLElement;
				Object.assign(gap.style, {
					flex: "none",
					height: px(box.height),
					padding: "0",
					width: px(box.width),
				});
				twin.append(gap);
			} else {
				twin.append(copy(child));
			}
		}
	}
	return twin;
}

/** What a copy does not keep: how far its boxes are scrolled. */
function scrollAs(twin: Element, el: Element) {
	if (el.scrollLeft || el.scrollTop) {
		twin.scrollTo({
			behavior: "instant",
			left: el.scrollLeft,
			top: el.scrollTop,
		});
	}
	const twins = twin.children;
	const own = [...el.children].filter(
		(child) => !child.matches("iframe,script,audio")
	);
	own.forEach((child, i) => {
		const other = twins[i];
		if (other?.childElementCount) {
			scrollAs(other, child);
		}
	});
}

/**
 * Draws `parts` on a new sheet, where they are on the screen when they are not
 * moved by `x`.
 */
export function drawCopy(
	layer: Layer,
	parts: readonly HTMLElement[],
	x: number
) {
	const sheet = layer.sheet();
	const at = layer.el.getBoundingClientRect();
	for (const part of parts) {
		const box = part.getBoundingClientRect();
		if (isOff(box)) {
			continue;
		}
		const twin = copy(part) as HTMLElement;
		sheet.append(twin);
		Object.assign(twin.style, {
			animation: "none",
			flex: "none",
			height: px(box.height),
			left: px(box.left - at.left - x),
			margin: "0",
			position: "absolute",
			top: px(box.top - at.top),
			transform: "none",
			width: px(box.width),
		});
		scrollAs(twin, part);
	}
	return sheet;
}

/** Draws the shape of a page that is not here yet, with the tab's name. */
export function drawShape(
	layer: Layer,
	name: string,
	place: { left: number; top: number; width: number }
) {
	const sheet = layer.sheet();
	const at = layer.el.getBoundingClientRect();
	const page = document.createElement("div");
	page.className = "tab-shape";
	const title = document.createElement("p");
	title.textContent = name;
	page.append(title, ...[0, 1, 2, 3].map(() => document.createElement("i")));
	Object.assign(page.style, {
		left: px(place.left - at.left),
		top: px(place.top - at.top),
		width: px(place.width),
	});
	sheet.append(page);
	return sheet;
}
