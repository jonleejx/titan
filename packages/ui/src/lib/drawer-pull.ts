import { drawerParts } from "./drawer-parts";
import { PHONE_QUERY } from "./phone";
import { KEYBOARD_MIN, readViewport, watchViewport } from "./screen-keyboard";
import {
	placeSheet,
	type SheetHeights,
	type SheetStop,
	settleSheet,
	sheetHeights,
	sheetTypingHeight,
} from "./sheet-snap";

/*
 * Every drawer of a phone moves with this (#6965): it opens at half the screen
 * at most, one with more to show is pulled up to nearly all of it, down again
 * to half, and from there shut. By its handle, its header, or its content:
 * that scrolls only while the drawer is at its full height or the list is not
 * at its top. A tap on the handle goes to the other height, and typing takes
 * the full one. drawer-grip.tsx and bottom-sheet.tsx attach it; what the
 * browser may scroll by itself is in styles/drawer-phone.css.
 *
 * Fingers on the handle are pointer events, on the content passive touch ones,
 * and never a `touchmove` that can call preventDefault: on a busy page iPadOS
 * 26.0 to 26.3 loses such a touch, and then no page of the tab scrolls until
 * the player changes apps (#2888, WebKit bug 306598).
 */

export interface PullOptions {
	/** Closes the drawer; it may ask first, and then stay. */
	close: () => void;
	/** The part whose tap goes to the other height. */
	handle: string;
	/**
	 * A sheet with a height of its own (bottom-sheet.tsx). The rest are as high
	 * as their content, up to a height.
	 */
	sized?: boolean;
}

interface Drag {
	heights: SheetHeights;
	/** Went down on the handle and has not moved yet: a tap. */
	isTap: boolean;
	lastT: number;
	lastY: number;
	pointer: number;
	speed: number;
	startH: number;
	startY: number;
}

/** A finger that stopped this long (ms) before letting go was not flicking. */
const STILL_MS = 90;
/** Moved less than this (px), the handle was tapped. */
const TAP_SLOP = 6;
/** Moved this far (px), a finger on the content goes up, down or sideways. */
const AXIS_SLOP = 8;
/** With less than this (px) more to show, a drawer has one height. */
const GROWS_MIN = 24;
/** Pulled down this far (px) while typing, the keyboard goes. */
const HIDE_KEYBOARD = 32;
/** Longer than any drawer moves to its height (styles/motion.css). */
const SETTLE_MS = 450;
/** How often (ms) new content is measured. */
const LOOK_MS = 150;
const INTERACTIVE =
	"a,button,input,textarea,select,label,[role=button],[contenteditable=true]";
const TYPED_IN =
	"textarea,[contenteditable=true],input:not([type=range],[type=checkbox],[type=radio],[type=color],[type=file])";

const px = (n: number) => `${Math.round(n)}px`;

export function attachPull(
	popup: HTMLElement,
	{ close, handle, sized = false }: PullOptions
): () => void {
	const parts = drawerParts(popup);
	let stop: SheetStop = "half";
	let drag: Drag | null = null;
	let touch: { id: number; x: number; y: number } | null = null;
	let settled: ReturnType<typeof setTimeout> | undefined;
	let look: ReturnType<typeof setTimeout> | undefined;
	let frame = 0;
	/** Shut but kept on the page. */
	let away = false;

	const onPhone = () => window.matchMedia(PHONE_QUERY).matches;
	const typing = () => popup.hasAttribute("data-keyboard");

	/** With the keyboard up it takes all the room over it. */
	const typingRoom = () =>
		sheetTypingHeight(readViewport().height - parts.above());

	/** The most it takes at each stop. Only a phone has the full one. */
	const caps = (): SheetHeights => {
		const all = sheetHeights(
			readViewport().height,
			parts.above() + parts.below()
		);
		return onPhone() ? all : { full: all.half, half: all.half };
	};

	/** Its two heights now: no higher than what it has to show. */
	const heights = (): SheetHeights => {
		const now = popup.offsetHeight;
		if (typing()) {
			return { full: now, half: now };
		}
		const cap = caps();
		const half = Math.min(cap.half, now);
		const all = now + parts.hidden(now >= cap.half - 1);
		return { full: Math.max(half, Math.min(cap.full, all)), half };
	};
	const grows = ({ full, half }: SheetHeights) => full > half + GROWS_MIN;

	/** Gives it `room` px; null is what the styles give it. */
	const setRoom = (room: number | null) => {
		if (sized) {
			popup.style.height = room === null ? "" : px(room);
		} else if (room === null) {
			popup.style.removeProperty("max-height");
		} else {
			// The styles say it with `!important` too.
			popup.style.setProperty("max-height", px(room), "important");
		}
	};

	/** Where it stays between two pulls, with room for content that grows. */
	const rest = () => {
		clearTimeout(settled);
		settled = undefined;
		const pulledUp = stop === "full" && !typing();
		if (pulledUp && onPhone()) {
			parts.lift(caps());
		} else {
			parts.restore();
		}
		if (!sized) {
			setRoom(pulledUp && onPhone() ? caps().full : null);
			return;
		}
		if (typing()) {
			setRoom(typingRoom());
			return;
		}
		const { half } = sheetHeights(readViewport().height);
		setRoom(pulledUp ? Math.max(half, heights().full) : half);
	};

	/** Tells the styles what a finger on the content does (drawer-phone.css). */
	const mark = () => {
		if (!onPhone()) {
			popup.removeAttribute("data-pull");
			return;
		}
		if (popup.offsetHeight === 0) {
			// Closed but kept on the page: it has this again when it opens.
			return;
		}
		const scrolls = parts.mark();
		const pulls =
			stop === "half" && !typing() && (!scrolls || grows(heights()));
		const now = pulls ? "half" : "full";
		if (popup.getAttribute("data-pull") !== now) {
			popup.setAttribute("data-pull", now);
		}
	};

	const seen = () => {
		look = undefined;
		if (drag) {
			return;
		}
		if (popup.offsetHeight === 0 && stop === "full") {
			// Closed but kept on the page: it opens at half again.
			stop = "half";
			rest();
		} else if (sized && stop === "full" && !settled) {
			rest();
		}
		mark();
	};
	/**
	 * After the next frame: measuring lays the drawer out, and one that opens
	 * has to be on the screen first.
	 */
	const lookSoon = () => {
		if (frame || look) {
			return;
		}
		frame = requestAnimationFrame(() => {
			frame = 0;
			look = setTimeout(seen, LOOK_MS);
		});
	};

	/** Moves from where it is to one of its heights. */
	const go = (to: SheetStop, { [to]: room }: SheetHeights) => {
		stop = to;
		if (to === "full") {
			parts.lift(caps());
		}
		popup.style.transition = "none";
		setRoom(popup.offsetHeight);
		// The browser has to see where it starts.
		popup.getBoundingClientRect();
		popup.style.transition = "";
		popup.style.transform = "";
		setRoom(room);
		clearTimeout(settled);
		settled = setTimeout(() => {
			rest();
			mark();
		}, SETTLE_MS);
		mark();
	};

	const begin = (pointer: number, y: number, t: number, isTap: boolean) => {
		clearTimeout(settled);
		settled = undefined;
		const now = heights();
		drag = {
			heights: now,
			isTap,
			lastT: t,
			lastY: y,
			pointer,
			speed: 0,
			startH: popup.offsetHeight,
			startY: y,
		};
		popup.style.transition = "none";
		if (grows(now)) {
			setRoom(drag.startH);
			parts.lift(caps());
		}
	};

	const move = (y: number, t: number) => {
		if (!drag || (drag.isTap && Math.abs(y - drag.startY) < TAP_SLOP)) {
			return;
		}
		drag.isTap = false;
		drag.speed = (y - drag.lastY) / Math.max(1, t - drag.lastT);
		drag.lastY = y;
		drag.lastT = t;
		const { height, shift } = placeSheet(
			drag.startH - (y - drag.startY),
			drag.heights
		);
		if (!typing()) {
			setRoom(height);
		}
		popup.style.transform = shift > 0 ? `translateY(${px(shift)})` : "";
	};

	/** It closes, or goes back up over the keyboard. */
	const letGo = (shuts: boolean, pulled: number) => {
		// In the same frame: a close slides on from where the finger let go, and
		// a drawer that stays goes back up.
		popup.style.transition = "";
		popup.style.transform = "";
		if (shuts) {
			settled = setTimeout(() => {
				settled = undefined;
				if (popup.hasAttribute("data-open")) {
					rest();
				}
			}, SETTLE_MS);
			close();
		} else if (pulled > HIDE_KEYBOARD) {
			(document.activeElement as HTMLElement | null)?.blur();
		}
	};

	const end = (t: number, cancelled: boolean) => {
		if (!drag) {
			return;
		}
		const done = drag;
		drag = null;
		const pulled = done.lastY - done.startY;
		if (done.isTap) {
			popup.style.transition = "";
			if (cancelled || typing()) {
				rest();
				return;
			}
			const up = stop === "half" && grows(done.heights);
			go(up ? "full" : "half", done.heights);
			return;
		}
		const speed = t - done.lastT > STILL_MS ? 0 : done.speed;
		const to = settleSheet(done.startH - pulled, speed, done.heights);
		if (to !== "closed" && !typing()) {
			go(to, done.heights);
			return;
		}
		letGo(to === "closed", pulled);
	};

	const onPointerDown = (e: PointerEvent) => {
		const target = e.target as Element | null;
		if (touch || drag || e.button > 0 || !target) {
			return;
		}
		const held = target.closest(handle);
		// A sheet with its own height is the same one on a tablet.
		if (
			!((held || parts.isHeader(target)) && (sized || onPhone())) ||
			target.closest(INTERACTIVE)
		) {
			return;
		}
		popup.setPointerCapture(e.pointerId);
		begin(e.pointerId, e.clientY, e.timeStamp, Boolean(held));
	};
	const onPointerMove = (e: PointerEvent) => {
		if (!touch && e.pointerId === drag?.pointer) {
			move(e.clientY, e.timeStamp);
		}
	};
	const onPointerEnd = (e: PointerEvent) => {
		if (!touch && e.pointerId === drag?.pointer) {
			end(e.timeStamp, e.type === "pointercancel");
		}
	};

	const fingerOf = (e: TouchEvent) =>
		[...e.changedTouches].find((finger) => finger.identifier === touch?.id);
	const onTouchStart = (e: TouchEvent) => {
		const [finger] = e.changedTouches;
		if (e.touches.length > 1 || !finger) {
			return;
		}
		if (touch) {
			// What the last finger was on went away, and its end with it.
			end(e.timeStamp, true);
			touch = null;
		}
		if (drag) {
			return;
		}
		if (onPhone() && !typing() && parts.takes(e.target as Element)) {
			touch = { id: finger.identifier, x: finger.clientX, y: finger.clientY };
		}
	};
	const onTouchMove = (e: TouchEvent) => {
		const finger = fingerOf(e);
		if (!(touch && finger)) {
			return;
		}
		if (drag) {
			move(finger.clientY, e.timeStamp);
			return;
		}
		const x = Math.abs(finger.clientX - touch.x);
		const y = finger.clientY - touch.y;
		if (Math.max(x, Math.abs(y)) < AXIS_SLOP) {
			return;
		}
		const free = popup.getAttribute("data-pull") === "half" || y > 0;
		if (x < Math.abs(y) && free && parts.atTop(e.target as Element)) {
			begin(touch.id, finger.clientY, e.timeStamp, false);
		} else {
			touch = null;
		}
	};
	const onTouchEnd = (e: TouchEvent) => {
		if (fingerOf(e)) {
			end(e.timeStamp, e.type === "touchcancel");
			touch = null;
		}
	};

	const onInput = (e: Event) => {
		if (
			stop === "half" &&
			!typing() &&
			(e.target as Element).matches(TYPED_IN)
		) {
			const now = heights();
			if (grows(now)) {
				go("full", now);
			}
		}
	};

	/** Tells the styles how high the keyboard is and what room is left. */
	const onViewport = () => {
		const { keyboard } = readViewport();
		const up = keyboard > KEYBOARD_MIN;
		popup.toggleAttribute("data-keyboard", up);
		if (up) {
			popup.style.setProperty("--sheet-kb", px(keyboard));
			popup.style.setProperty("--sheet-room", px(typingRoom()));
			// It stays up when the keyboard goes.
			stop = "full";
		} else {
			popup.style.removeProperty("--sheet-kb");
			popup.style.removeProperty("--sheet-room");
		}
		if (!drag) {
			rest();
			lookSoon();
		}
	};

	// A drawer opened from a field finds the keyboard up already. Else it does
	// not ask: reading the window's height lays the whole page out (#1459).
	if (document.activeElement?.matches(TYPED_IN)) {
		onViewport();
	} else if (sized) {
		rest();
	}

	const sizes = new ResizeObserver(() => {
		away = popup.offsetHeight === 0;
		if (away ? stop === "full" : !(drag || settled)) {
			lookSoon();
		}
	});
	sizes.observe(popup);
	const content = new MutationObserver(() => {
		if (!away) {
			lookSoon();
		}
	});
	content.observe(popup, { childList: true, subtree: true });
	const offViewport = watchViewport(onViewport);
	const off = new AbortController();
	const { signal } = off;
	const passive = { passive: true, signal } as const;
	popup.addEventListener("pointerdown", onPointerDown, { signal });
	popup.addEventListener("pointermove", onPointerMove, { signal });
	popup.addEventListener("pointerup", onPointerEnd, { signal });
	popup.addEventListener("pointercancel", onPointerEnd, { signal });
	popup.addEventListener("touchstart", onTouchStart, passive);
	popup.addEventListener("touchmove", onTouchMove, passive);
	popup.addEventListener("touchend", onTouchEnd, passive);
	popup.addEventListener("touchcancel", onTouchEnd, passive);
	popup.addEventListener("input", onInput, { signal });
	popup.addEventListener("scroll", parts.onScroll, {
		capture: true,
		passive: true,
		signal,
	});
	return () => {
		clearTimeout(settled);
		clearTimeout(look);
		cancelAnimationFrame(frame);
		sizes.disconnect();
		content.disconnect();
		offViewport();
		off.abort();
	};
}
