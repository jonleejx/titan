import { PHONE_QUERY } from "./phone";

/*
 * What a finger does on a phone besides tapping and scrolling (#6965), for
 * every page and drawer at once:
 *
 * - a swipe sideways goes to the next or previous tab, or to the next or
 *   previous thing in a window or part with buttons for that (`data-swipe`);
 * - a row or card that is held opens the menu of its "..." button.
 *
 * Each only presses a button or link that is there to see, so nothing can be
 * reached by a gesture alone. Pulling a list down to load it again is
 * pull-to-refresh.tsx. All listeners are passive but the one for the end of a
 * touch: why is in drawer-pull.ts.
 */

/** Held this long (ms), a row opens its menu, as a comment does. */
const HOLD_MS = 450;
/** A finger that moves this far (px) is not holding. */
const HOLD_SLOP = 10;
/** A swipe goes at least this far (px), in at most this long (ms). */
const SWIPE_MIN = 64;
const SWIPE_MS = 700;
/** And this many times as far sideways as up or down. */
const SWIPE_SLANT = 2;
/** From this close to the edge (px) a swipe is the phone's own "back". */
const EDGE = 24;

/** These use a sideways finger themselves. */
const OWN_SWIPE =
	"input,select,textarea,canvas,video,iframe,[contenteditable=true],[role=slider],[draggable=true],[data-comment],[aria-roledescription=carousel]";
/** A press on these is their own. */
const OWN_PRESS =
	"a,button,input,select,textarea,label,summary,video,audio,canvas,iframe,[role=button],[role=slider],[contenteditable=true],[draggable=true],[data-comment],[data-item-hover]";
const WINDOW = "[role=dialog],[role=alertdialog]";
const ROW = "li,tr,article,[role=row],[role=listitem],[data-slot=card]";
/** The "..." button of a row (lucide names its picture). */
const MORE = "button:has(>svg.lucide-ellipsis)";

export type SwipeWay = "next" | "previous";

/** Which way a finger swiped that moved `x`, `y` px in `ms`; null: it did not. */
export function swipeWay(x: number, y: number, ms: number): SwipeWay | null {
	if (
		ms > SWIPE_MS ||
		Math.abs(x) < SWIPE_MIN ||
		Math.abs(x) < Math.abs(y) * SWIPE_SLANT
	) {
		return null;
	}
	return x < 0 ? "next" : "previous";
}

/** The one beside the lit one; undefined at the ends, and when none is lit. */
export function neighbour<T>(
	all: readonly T[],
	isLit: (one: T) => boolean,
	way: SwipeWay
): T | undefined {
	const at = all.findIndex(isLit);
	return at < 0 ? undefined : all[at + (way === "next" ? 1 : -1)];
}

const shown = (el: Element) => el.getClientRects().length > 0;
const usable = (el: HTMLElement | undefined) =>
	el && !el.matches(":disabled,[aria-disabled=true]") ? el : undefined;

/** Does something between the finger and the page use a sideways move? */
function ownsSwipe(target: Element): boolean {
	if (target.closest(OWN_SWIPE)) {
		return true;
	}
	for (let el: Element | null = target; el; el = el.parentElement) {
		const { overflowX, touchAction } = getComputedStyle(el);
		if (touchAction === "none" || touchAction === "pan-y") {
			return true;
		}
		if (
			(overflowX === "auto" || overflowX === "scroll") &&
			el.scrollWidth > el.clientWidth + 1
		) {
			return true;
		}
	}
	return false;
}

/** The tabs of `el` itself, not those of tabs inside it. */
function tabsOf(el: Element): HTMLElement[] {
	return el.matches("[data-slot=tabs]")
		? [...el.querySelectorAll<HTMLElement>("[role=tab]")].filter(
				(tab) => tab.closest("[data-slot=tabs]") === el && usable(tab)
			)
		: [];
}

/** What a swipe that started on `target` presses. */
function swipeTo(target: Element, way: SwipeWay): HTMLElement | undefined {
	for (let el: Element | null = target; el; el = el.parentElement) {
		const isWindow: boolean = el.matches(WINDOW);
		const tabs = tabsOf(el);
		if (tabs.length > 0) {
			return neighbour(
				tabs,
				(tab) => tab.getAttribute("aria-selected") === "true",
				way
			);
		}
		if (isWindow || el.matches("[data-swipe-area]")) {
			const step = el.querySelector<HTMLElement>(`[data-swipe=${way}]`);
			if (step || isWindow) {
				return step && shown(step) ? usable(step) : undefined;
			}
		}
	}
	if (!target.closest("main")) {
		return;
	}
	// The page's own tabs; of two rows the lower one, which is inside the other.
	const bar = [...document.querySelectorAll("[data-swipe-tabs]")]
		.filter(shown)
		.at(-1);
	return neighbour(
		[...(bar?.querySelectorAll<HTMLElement>("a[href]") ?? [])].filter(shown),
		(tab) => tab.getAttribute("aria-current") === "page",
		way
	);
}

/** A link laid over its whole card: a press on it is one on the card. */
const coversCard = (el: Element) =>
	el.matches("a") && getComputedStyle(el, "::after").position === "absolute";

/** The row that is held at `target`, with its one menu button. */
function heldRow(
	target: Element
): { more: HTMLElement; row: HTMLElement } | undefined {
	const own = target.closest(OWN_PRESS);
	if (own && !coversCard(own)) {
		return;
	}
	let row = target.closest<HTMLElement>(ROW);
	while (row && !row.closest("[data-no-hold]")) {
		// Not the buttons of the rows and comments inside it.
		const [more, another] = [...row.querySelectorAll<HTMLElement>(MORE)].filter(
			(button) =>
				button.closest(`${ROW},[data-comment]`) === row && shown(button)
		);
		if (more) {
			return another || !usable(more) ? undefined : { more, row };
		}
		row = row.parentElement?.closest<HTMLElement>(ROW) ?? null;
	}
}

interface Finger {
	held?: { more: HTMLElement; row: HTMLElement };
	id: number;
	moved: boolean;
	t: number;
	target: Element;
	timer?: ReturnType<typeof setTimeout>;
	/** Its menu is open: letting go is no tap. */
	used: boolean;
	x: number;
	y: number;
}

/** Watches the whole page; returns what stops it. */
export function watchGestures(): () => void {
	const phone = window.matchMedia(PHONE_QUERY);
	let finger: Finger | null = null;

	/** While a row may be held, the phone selects no text in it. */
	const keepText = (row: HTMLElement, keep: boolean) => {
		row.style.setProperty("-webkit-touch-callout", keep ? "none" : "");
		row.style.setProperty("-webkit-user-select", keep ? "none" : "");
		row.style.setProperty("user-select", keep ? "none" : "");
	};
	const drop = () => {
		clearTimeout(finger?.timer);
		if (finger?.held) {
			keepText(finger.held.row, false);
		}
		finger = null;
	};
	const openMenu = () => {
		if (!finger?.held || finger.used || finger.moved) {
			return;
		}
		clearTimeout(finger.timer);
		finger.used = true;
		if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
			navigator.vibrate?.(10);
		}
		finger.held.more.click();
	};

	const onStart = (e: TouchEvent) => {
		drop();
		const [touch] = e.changedTouches;
		if (!(phone.matches && touch) || e.touches.length > 1) {
			return;
		}
		const target = e.target as Element;
		const held = heldRow(target);
		finger = {
			held,
			id: touch.identifier,
			moved: false,
			t: e.timeStamp,
			target,
			used: false,
			x: touch.clientX,
			y: touch.clientY,
		};
		if (held) {
			keepText(held.row, true);
			finger.timer = setTimeout(openMenu, HOLD_MS);
		}
	};
	const ofFinger = (e: TouchEvent) =>
		[...e.changedTouches].find((touch) => touch.identifier === finger?.id);
	const onMove = (e: TouchEvent) => {
		const touch = ofFinger(e);
		if (
			finger &&
			touch &&
			!finger.moved &&
			Math.hypot(touch.clientX - finger.x, touch.clientY - finger.y) > HOLD_SLOP
		) {
			finger.moved = true;
			clearTimeout(finger.timer);
		}
	};
	const onEnd = (e: TouchEvent) => {
		const touch = ofFinger(e);
		if (!(finger && touch)) {
			return;
		}
		const { moved, t, target, used, x, y } = finger;
		drop();
		if (used) {
			// The phone would press what lies under the finger now: the menu's
			// backdrop, which closes it.
			if (e.cancelable) {
				e.preventDefault();
			}
			return;
		}
		const way = swipeWay(touch.clientX - x, touch.clientY - y, e.timeStamp - t);
		if (
			!(moved && way) ||
			x < EDGE ||
			x > window.innerWidth - EDGE ||
			!target.isConnected ||
			ownsSwipe(target) ||
			window.getSelection()?.isCollapsed === false
		) {
			return;
		}
		swipeTo(target, way)?.click();
	};
	const onContextMenu = (e: Event) => {
		// Android says so itself when a finger is held, a little before the timer.
		if (finger?.held && !finger.moved) {
			e.preventDefault();
			openMenu();
		}
	};

	const off = new AbortController();
	const { signal } = off;
	const passive = { passive: true, signal } as const;
	document.addEventListener("touchstart", onStart, passive);
	document.addEventListener("touchmove", onMove, passive);
	document.addEventListener("touchend", onEnd, { passive: false, signal });
	document.addEventListener("touchcancel", drop, passive);
	document.addEventListener("contextmenu", onContextMenu, { signal });
	return () => {
		drop();
		off.abort();
	};
}
