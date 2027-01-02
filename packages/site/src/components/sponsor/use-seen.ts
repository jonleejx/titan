"use client";

import { type RefObject, useEffect } from "react";

/** Half of it, for a second: less is not a view of an ad. */
const SEEN_PART = 0.5;
const SEEN_MS = 1000;

/**
 * Runs `onSeen` once half of the element was on screen for a second, and
 * again when `key` names something else. Without a key nothing is watched. A
 * part cut off by a box around it, as in the closed sidebar, is not on screen.
 */
export function useSeen(
	ref: RefObject<HTMLElement | null>,
	key: string | undefined,
	onSeen: () => void
) {
	useEffect(() => {
		const element = ref.current;
		if (!(element && key) || typeof IntersectionObserver === "undefined") {
			return;
		}
		let timer: ReturnType<typeof setTimeout> | undefined;
		const watch = new IntersectionObserver(
			(entries) => {
				clearTimeout(timer);
				if ((entries.at(-1)?.intersectionRatio ?? 0) >= SEEN_PART) {
					timer = setTimeout(() => {
						watch.disconnect();
						onSeen();
					}, SEEN_MS);
				}
			},
			{ threshold: SEEN_PART }
		);
		watch.observe(element);
		return () => {
			clearTimeout(timer);
			watch.disconnect();
		};
	}, [ref, key, onSeen]);
}
