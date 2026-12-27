"use client";

import {
	TooltipProvider as TooltipProviderPrimitive,
	type TooltipProviderProps,
} from "@base-ui/react/tooltip/provider";

/**
 * The delay all tooltips on a page share. Every page mounts it, so it is a file
 * of its own: "@base-ui/react/tooltip" also brings the code that places a popup,
 * 30 KB that only a page with a tooltip needs. The package has no entry for the
 * provider alone, patches/@base-ui%2Freact@1.9.0.patch adds one.
 */
export function TooltipProvider({ delay = 0, ...props }: TooltipProviderProps) {
	return <TooltipProviderPrimitive delay={delay} {...props} />;
}
