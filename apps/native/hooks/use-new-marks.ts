import { useSyncExternalStore } from "react";

import { newMarks } from "@/lib/new-marks";

/** The ids of the "New" marks that show for this player (lib/new-marks.ts). */
export const useNewMarks = (): ReadonlySet<string> =>
	useSyncExternalStore(newMarks.subscribe, newMarks.fresh, newMarks.fresh);
