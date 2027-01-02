// The sponsor's line of packages/site that the launcher shows (#953), declared
// as in site-modules.d.ts.

declare module "@hype/site/components/sponsor/sponsor-spot" {
	import type { AdPagePlace } from "@hype/contracts/ad-earnings";
	import type {
		PageSponsorSurface,
		SponsorLine,
	} from "@hype/contracts/sponsor-lines";
	import type { ComponentType } from "react";

	interface SpotProps {
		initial?: SponsorLine;
		place?: AdPagePlace;
		surface: PageSponsorSurface;
	}
	export const SponsorSpot: ComponentType<SpotProps>;
}
