"use client";

import { watchGestures } from "@hype/ui/lib/touch-gestures";
import { useEffect } from "react";

/**
 * Swipes between tabs and holds on rows, on a phone (#6965). One for the whole
 * site, in the providers; it draws nothing.
 */
export function TouchGestures() {
	useEffect(() => watchGestures(), []);
	return null;
}
