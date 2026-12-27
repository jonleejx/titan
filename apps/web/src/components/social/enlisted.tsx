import { ViewerDate } from "@/components/core/viewer-date";
import type { ProfileView } from "@/components/social/types";

const GENERATION = { 1: "1st Gen", 2: "2nd Gen", 3: "3rd Gen" } as const;

/**
 * When a player joined and on which Titan. One element: the row around it
 * spaces its children apart. Only Titan 1 kept no dates; a Titan 3 profile
 * without one is not old.
 */
export function Enlisted({
	enlisted: { at, generation },
}: {
	enlisted: ProfileView["enlisted"];
}) {
	if (at) {
		return (
			<span>
				Enlisted on <ViewerDate at={at} /> ({GENERATION[generation]})
			</span>
		);
	}
	return generation === 3 ? (
		<span>Enlisted on Titan 3 (3rd Gen)</span>
	) : (
		<span>Enlisted sometime very long ago (1st Gen)</span>
	);
}
