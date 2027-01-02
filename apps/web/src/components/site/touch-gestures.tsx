"use client";

import { watchGestures } from "@hype/ui/lib/touch-gestures";
import { watchTabs } from "@hype/ui/lib/watch-tabs";
import { useEffect } from "react";

/**
 * Tabs that slide (#6988), swipes and holds on rows, on a phone (#6965). One
 * for the whole site, in the providers; it draws nothing.
 */
export function TouchGestures() {
	useEffect(() => watchGestures(), []);
	useEffect(() => watchTabs(), []);
	return null;
}
