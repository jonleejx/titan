"use client";

import type { ReactNode } from "react";

import { useListSettled } from "@/components/site/remembered-list";
import { SectionVisit } from "@/components/site/section-visit";

/**
 * Clears the Updates counter once the newest updates are on screen: not while
 * the saved view is still loading over them, and not for a view without them
 * (an old year, the oldest first, a search).
 */
export function HubVisit({
	children,
	newest,
}: {
	children: ReactNode;
	newest: boolean;
}) {
	const settled = useListSettled();
	return (
		<SectionVisit section={newest && settled ? "updates" : null}>
			{children}
		</SectionVisit>
	);
}
