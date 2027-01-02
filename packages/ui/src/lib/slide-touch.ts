import { PHONE_QUERY } from "./phone";
import { ownsSwipe } from "./touch-gestures";

/*
 * Reads a finger that moves something to the side, for tab-slide.ts. It says
 * nothing while the finger scrolls the page, and leaves alone what uses a
 * sideways finger itself and the edges of the screen (the phone's own Back).
 * All listeners are passive: why is in drawer-pull.ts.
 */

/** From this close to the edge (px) a finger is the phone's own "back". */
const EDGE = 24;
/** How far a finger moves (px) before its direction is read. */
const SLOP = 8;
/** The speed is that of the last moves of the finger, in ms. */
const RECENT = 100;
/** A finger that stood still this long (ms) before it let go is no flick. */
const PAUSE = 80;
/** Behind a menu that opened under the finger. */
const BEHIND = "[inert],[aria-hidden=true]";

export interface Drag {
	/** It let go at `speed` (px per ms), or the phone took it away. */
	end: (speed: number, letGo: boolean) => void;
	/** How far it is from where it began. */
	move: (way: number) => void;
}

/**
 * Watches every finger on the page. `take` is asked when one goes sideways,
 * and gives what it moves; returns what stops it.
 */
export function watchDrags(take: (target: Element) => Drag | null): () => void {
	const phone = window.matchMedia(PHONE_QUERY);
	const off = new AbortController();
	let touch = new AbortController();

	const onStart = (event: TouchEvent) => {
		const [first] = event.touches;
		const target = event.target as Element;
		if (
			!(first && phone.matches) ||
			event.touches.length > 1 ||
			first.clientX < EDGE ||
			first.clientX > window.innerWidth - EDGE ||
			(window.visualViewport?.scale ?? 1) > 1.01
		) {
			return;
		}
		touch.abort();
		const own = new AbortController();
		touch = own;
		const { clientX: x, clientY: y, identifier } = first;
		let start = x;
		let drag: Drag | null = null;
		let recent = [{ at: event.timeStamp, x }];
		const ours = (e: TouchEvent) =>
			[...e.touches].find((each) => each.identifier === identifier);

		/** What this finger moves; null: nothing, it is for something else. */
		const begin = () =>
			!target.isConnected ||
			target.closest(BEHIND) ||
			ownsSwipe(target) ||
			window.getSelection()?.isCollapsed === false
				? null
				: take(target);

		const move = (e: TouchEvent) => {
			const finger = ours(e);
			if (!finger) {
				return;
			}
			if (!drag) {
				const across = Math.abs(finger.clientX - x);
				const down = Math.abs(finger.clientY - y);
				if (e.touches.length === 1 && Math.max(across, down) < SLOP) {
					return;
				}
				drag = e.touches.length > 1 || down > across ? null : begin();
				if (!drag) {
					own.abort();
					return;
				}
				start = finger.clientX;
			}
			recent = [
				...recent.filter(({ at }) => e.timeStamp - at < RECENT),
				{ at: e.timeStamp, x: finger.clientX },
			];
			drag.move(finger.clientX - start);
		};

		const end = (e: TouchEvent, letGo: boolean) => {
			// Another finger that lets go ends nothing.
			if (letGo && ours(e)) {
				return;
			}
			own.abort();
			const [from] = recent;
			const last = recent.at(-1);
			if (!(drag && from && last)) {
				return;
			}
			const rested = e.timeStamp - last.at > PAUSE;
			const speed = (last.x - from.x) / Math.max(1, last.at - from.at);
			drag.end(rested ? 0 : speed, letGo);
		};

		// On the touched element: it gets its events also when it is replaced.
		const quiet = { passive: true, signal: own.signal } as const;
		target.addEventListener("touchmove", move as EventListener, quiet);
		target.addEventListener(
			"touchend",
			((e: TouchEvent) => end(e, true)) as EventListener,
			quiet
		);
		target.addEventListener(
			"touchcancel",
			((e: TouchEvent) => end(e, false)) as EventListener,
			quiet
		);
	};

	document.addEventListener("touchstart", onStart, {
		passive: true,
		signal: off.signal,
	});
	return () => {
		touch.abort();
		off.abort();
	};
}
