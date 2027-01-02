import type { SheetHeights } from "./sheet-snap";

/*
 * What is inside a drawer, for the pull (drawer-pull.ts): its lists that
 * scroll, how much of them is out of sight, and which part a finger is on.
 */

/** Parts that scroll up and down. */
const LISTS =
	'[class*="overflow-y-auto"],[class*="overflow-auto"],[class*="overflow-y-scroll"],[data-slot="scroll-area-viewport"],[data-sheet-body]';
/** A finger on these, and on one that scrolls sideways, may move the drawer. */
const PULLED = `${LISTS},[class*="overflow-x-auto"]`;
/** These have their own use for a finger that moves. */
const OWN_TOUCH =
	"input[type=range],[role=slider],canvas,video,iframe,select,textarea,[contenteditable=true]";
const SCROLLS = /auto|scroll/;

/** From `from` up to the drawer with it; empty when it is not inside. */
function upTo(popup: HTMLElement, from: Element | null): HTMLElement[] {
	const path: HTMLElement[] = [];
	let at: Element | null = from;
	while (at && at !== popup) {
		path.push(at as HTMLElement);
		at = at.parentElement;
	}
	return at ? [...path, popup] : [];
}

/** How much of it is out of sight (px); nothing when it does not scroll. */
function over(el: HTMLElement): number {
	const more = el.scrollHeight - el.clientHeight;
	return more > 1 && SCROLLS.test(getComputedStyle(el).overflowY) ? more : 0;
}

/**
 * How far it is from its top (px). A chat that grows from the bottom counts up
 * from there: 0 is its last line, and its top is below zero.
 */
function fromTop(el: Element): number {
	if (el.scrollTop > 0) {
		return el.scrollTop;
	}
	const more = el.scrollHeight - el.clientHeight;
	if (more <= 1 || getComputedStyle(el).flexDirection !== "column-reverse") {
		return 0;
	}
	const top = more + el.scrollTop;
	return top > 1 ? top : 0;
}

export function drawerParts(popup: HTMLElement) {
	/** The heights of the parts that got more, as they were. */
	const lifted = new Map<HTMLElement, string>();

	const lists = () =>
		[...popup.querySelectorAll<HTMLElement>(LISTS)].filter(
			(el) => over(el) > 0
		);
	const limited = (el: HTMLElement) =>
		getComputedStyle(el).maxHeight.endsWith("px");

	return {
		/** Nothing under the finger is scrolled: a pull moves the drawer. */
		atTop: (target: Element) =>
			upTo(popup, target).every((el) => fromTop(el) === 0),

		/** The clock and the camera over the page (px), in the installed app. */
		above: (): number =>
			Number.parseFloat(getComputedStyle(popup).scrollMarginTop) || 0,

		/** The space under it (px): the gap and the home indicator. */
		below: (): number => {
			for (const el of [popup, popup.parentElement]) {
				const style = el ? getComputedStyle(el) : null;
				if (style?.position === "fixed") {
					return Number.parseFloat(style.bottom) || 0;
				}
			}
			return 0;
		},

		/**
		 * How much it has out of sight (px). `full` is a drawer that takes all
		 * it may: a shorter one only hides what a list with a limit of its own
		 * hides.
		 */
		hidden: (full: boolean): number => {
			const inside = lists()
				.filter((el) => full || limited(el))
				.map(over);
			return over(popup) + Math.max(0, ...inside);
		},

		/** On the pinned header, which pulls like the handle. */
		isHeader: (target: Element): boolean => {
			const header = target.closest('[data-slot$="-header"]');
			const holder = header?.parentElement;
			return Boolean(
				holder &&
					(holder === popup ||
						(holder.matches("form") && holder.parentElement === popup))
			);
		},

		/** A list with a limit of its own (`max-h-[40dvh]`) grows along. */
		lift: ({ full, half }: SheetHeights) => {
			for (const list of lists()) {
				for (const el of upTo(popup, list).slice(0, -1)) {
					if (!lifted.has(el) && limited(el)) {
						const max = Number.parseFloat(getComputedStyle(el).maxHeight);
						lifted.set(el, el.style.maxHeight);
						el.style.maxHeight = `${Math.round(max + full - half)}px`;
					}
				}
			}
		},

		/**
		 * Marks what is scrolled, and tells if anything can be. The styles find
		 * the lists by `data-pull-list`: by their classes, each change of the
		 * drawer would restyle all that is in it.
		 */
		mark: (): boolean => {
			const found = lists();
			const own = over(popup) > 0;
			for (const el of popup.querySelectorAll(PULLED)) {
				el.toggleAttribute("data-pull-list", true);
			}
			for (const el of popup.querySelectorAll("[data-mid]")) {
				el.toggleAttribute("data-mid", fromTop(el) > 0);
			}
			for (const el of [popup, ...found]) {
				el.toggleAttribute("data-mid", fromTop(el) > 0);
			}
			return own || found.length > 0;
		},

		onScroll: ({ target }: Event) => {
			if (target instanceof Element) {
				target.toggleAttribute("data-mid", fromTop(target) > 0);
			}
		},

		restore: () => {
			for (const [el, was] of lifted) {
				el.style.maxHeight = was;
			}
			lifted.clear();
		},

		/**
		 * May a finger that starts here move the drawer? Not on a part with its
		 * own use for it (a slider, a map), nor where the browser scrolls by
		 * itself: in the middle of a list, or one the styles do not know.
		 */
		takes: (target: Element): boolean => {
			const path = upTo(popup, target);
			return (
				path.length > 0 &&
				!target.closest(OWN_TOUCH) &&
				path.every((el) => {
					const { overflowX, overflowY, touchAction } = getComputedStyle(el);
					const scrolls = SCROLLS.test(overflowX) || SCROLLS.test(overflowY);
					return !(
						touchAction === "none" ||
						(scrolls && touchAction === "auto")
					);
				})
			);
		},
	};
}
