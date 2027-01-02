import type { PageSponsorSurface } from "@hype/contracts/sponsor-lines";
import { lazy, Suspense } from "react";

// The website's card: its own chunk, so the launcher opens without it.
const Slot = lazy(() =>
	import("./sponsor-slot").then((m) => ({ default: m.SponsorSlot }))
);

/** A sponsor's line (titantf/titan#953), or nothing while none is booked. */
export function SponsorSlotLazy({ surface }: { surface: PageSponsorSurface }) {
	return (
		<Suspense fallback={null}>
			<Slot surface={surface} />
		</Suspense>
	);
}
