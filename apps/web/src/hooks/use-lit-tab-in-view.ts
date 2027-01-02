import { showLitTab } from "@hype/ui/lib/lit-tab-in-view";
import { type RefObject, useEffect } from "react";

/**
 * Keeps the lit tab of a bar that scrolls sideways in view, on load and when
 * another tab is lit. Its edges fade while more tabs wait past them through
 * the shared scroll fade (#1120, packages/ui/src/styles/scroll-fade.css).
 */
export function useLitTabInView(
	ref: RefObject<HTMLElement | null>,
	active: string
) {
	useEffect(
		() => (active ? showLitTab(ref.current) : undefined),
		[ref, active]
	);
}
