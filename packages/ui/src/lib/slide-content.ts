import { showerOf } from "./slide-panels";

/*
 * What slides with a tab bar (tab-slide.ts): its tabs, the content they
 * change, and the box that content moves in. All of it is read from the page,
 * so a tab bar needs nothing of its own for it:
 *
 * - `Tabs` with `TabsContent`: the open panel, and the next one beside it;
 * - any other bar (`SubNav`, `Tabs` without panels): all that comes after the
 *   bar in its card, window or page.
 */

/** Every tab bar. `data-no-slide` on one keeps it still. */
const BAR =
	"[data-tab-bar]:not([data-no-slide]),[data-slot=tabs-list]:not([data-no-slide])";
const TAB = "a[href],[role=tab]";
const LIT = "[aria-current=page],[role=tab][aria-selected=true]";
const PANEL = ".motion-tab-panel";
/** As far as a tab's content goes. */
const WHOLE = "body,main,[role=dialog],[role=alertdialog]";
/** Stays where it is in a window whose tabs change. */
const STILL = "script,style,template,[data-slot$=-footer],[data-tab-layer]";
const CLEAR = "rgba(0, 0, 0, 0)";

const SCROLLS = /auto|scroll/;

export interface Content {
	parts: HTMLElement[];
	/** The box the content moves in, and is cut off by. */
	stage: HTMLElement;
}

export const isShown = (el: Element) => el.getClientRects().length > 0;

export const barOf = (tab: Element | null) =>
	tab?.closest(TAB)?.closest<HTMLElement>(BAR) ?? null;

export const tabsOf = (bar: Element) =>
	[...bar.querySelectorAll<HTMLElement>(TAB)].filter(
		(tab) => isShown(tab) && !tab.matches(":disabled,[aria-disabled=true]")
	);

export const litOf = (bar: Element) => bar.querySelector<HTMLElement>(LIT);

/** The tab beside the lit one; null at the ends, and when none is lit. */
export function tabBeside(bar: Element, dir: number) {
	const tabs = tabsOf(bar);
	const lit = litOf(bar);
	const at = lit ? tabs.indexOf(lit) : -1;
	return (at < 0 ? undefined : tabs[at + dir]) ?? null;
}

/** The same tab, also in a bar that another page drew again. */
export const keyOf = (tab: Element | null | undefined) =>
	tab ? (tab.getAttribute("href") ?? (tab.id || (tab.textContent ?? ""))) : "";

/** The bar with the tab `key`, also when another page drew it again. */
export function sameBar(bar: HTMLElement, key: string) {
	if (bar.isConnected && isShown(bar)) {
		return bar;
	}
	const name = bar.getAttribute("aria-label");
	return [...document.querySelectorAll<HTMLElement>(BAR)].find(
		(each) =>
			isShown(each) &&
			each.getAttribute("aria-label") === name &&
			tabsOf(each).some((tab) => keyOf(tab) === key)
	);
}

/** The panel of `root` itself (not of tabs inside it) that `fits`. */
const panelIn = (root: Element, fits: (panel: HTMLElement) => boolean) =>
	[...root.querySelectorAll<HTMLElement>(PANEL)].find(
		(panel) => panel.closest("[data-slot=tabs]") === root && fits(panel)
	);

const openPanel = (bar: Element) => {
	const root = bar.closest("[data-slot=tabs]");
	return root ? panelIn(root, (panel) => !panel.inert) : undefined;
};

/** The content is cut off here: a window, a card, a box that scrolls. */
function isStage(el: HTMLElement) {
	if (el.matches(WHOLE)) {
		return true;
	}
	const { backgroundColor, borderLeftWidth, overflowX, overflowY } =
		getComputedStyle(el);
	return (
		overflowX !== "visible" ||
		overflowY !== "visible" ||
		backgroundColor !== CLEAR ||
		borderLeftWidth !== "0px"
	);
}

function stageOf(el: HTMLElement) {
	let stage = el.parentElement ?? document.body;
	while (!isStage(stage) && stage.parentElement) {
		stage = stage.parentElement;
	}
	return stage;
}

/** `el`, or what is in it when it has no box of its own. */
function boxesOf(el: Element): HTMLElement[] {
	if (!(el instanceof HTMLElement) || el.matches(STILL)) {
		return [];
	}
	const { display, position } = getComputedStyle(el);
	if (display === "contents") {
		return [...el.children].flatMap(boxesOf);
	}
	return position === "fixed" || position === "absolute" || !el.offsetHeight
		? []
		: [el];
}

/** What comes after `el` beside it; in a row that is no content. */
function after(el: Element): HTMLElement[] {
	const { display, flexDirection } = getComputedStyle(
		el.parentElement ?? document.body
	);
	if (display.endsWith("flex") && flexDirection.startsWith("row")) {
		return [];
	}
	const found: HTMLElement[] = [];
	for (let it = el.nextElementSibling; it; it = it.nextElementSibling) {
		found.push(...boxesOf(it));
	}
	return found;
}

/** What the tabs of `bar` change; null: nothing that can be seen. */
export function contentOf(bar: HTMLElement): Content | null {
	const panel = openPanel(bar);
	if (panel) {
		return isShown(panel) ? { parts: [panel], stage: stageOf(panel) } : null;
	}
	const parts: HTMLElement[] = [];
	// The box the bar scrolls in is no card.
	let el = bar.closest<HTMLElement>("[data-slot=tabs-scroller]") ?? bar;
	while (el.parentElement) {
		parts.push(...after(el));
		el = el.parentElement;
		if (el.matches(WHOLE) || (parts.length > 0 && isStage(el))) {
			break;
		}
	}
	return parts.length > 0 ? { parts, stage: el } : null;
}

/** The bar whose content lies under `target`; of two, the inner one. */
export function barUnder(target: Element): HTMLElement | null {
	let found: { bar: HTMLElement; part: HTMLElement } | null = null;
	for (const bar of document.querySelectorAll<HTMLElement>(BAR)) {
		const part =
			isShown(bar) && !bar.closest("[inert]")
				? contentOf(bar)?.parts.find((each) => each.contains(target))
				: undefined;
		if (part && (!found || found.part.contains(part))) {
			found = { bar, part };
		}
	}
	return found?.bar ?? null;
}

/** What scrolls `el` up and down. */
export function scrollerOf(el: Element): Element {
	const root = document.scrollingElement ?? document.documentElement;
	for (let box = el.parentElement; box; box = box.parentElement) {
		if (box.matches("[role=dialog],[role=alertdialog]")) {
			return box;
		}
		if (
			box !== document.body &&
			box !== root &&
			box.scrollHeight > box.clientHeight + 1 &&
			SCROLLS.test(getComputedStyle(box).overflowY)
		) {
			return box;
		}
	}
	return root;
}

export const scrollsItself = (el: Element) =>
	SCROLLS.test(getComputedStyle(el).overflowY);

/** Draws the panel of `tab` beside the open one, when it has one. */
export function panelBeside(bar: Element, tab: HTMLElement) {
	const root = openPanel(bar) ? bar.closest("[data-slot=tabs]") : null;
	const show = root ? showerOf(root) : undefined;
	const { tab: value } = tab.dataset;
	if (!(root && show) || value === undefined) {
		return null;
	}
	show(value);
	const panel = panelIn(root, (each) => each.dataset.tab === value);
	// An empty one is filled when its tab is open.
	if (!panel?.offsetHeight) {
		show(null);
		return null;
	}
	return { drop: () => show(null), panel };
}
