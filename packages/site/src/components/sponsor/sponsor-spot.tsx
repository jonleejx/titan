"use client";

import type { AdPagePlace } from "@hype/contracts/ad-earnings";
import type {
	PageSponsorSurface,
	SponsorLine,
} from "@hype/contracts/sponsor-lines";

import { useMe } from "@/hooks/use-me";
import { seesAds } from "@/lib/sees-ads";

import { SponsorCard } from "./sponsor-card";
import { useSponsorLine } from "./use-sponsor-line";

interface SpotProps {
	/** The line the page came with; left out, it is read here. */
	initial?: SponsorLine;
	place?: AdPagePlace;
	surface: PageSponsorSurface;
}

function Spot(props: SpotProps) {
	const { close, count, line } = useSponsorLine(props);
	return (
		<SponsorCard
			line={line}
			look={props.surface === "sidebar" ? "sidebar" : "page"}
			onClose={close}
			onCount={count}
		/>
	);
}

/**
 * The sponsor line of the home page, the server list or the sidebar
 * (titantf/titan#953), here and in Titan Desktop. Who sees no ads (Titan+,
 * under 18, signed out) gets nothing, and neither does an empty slot.
 */
export function SponsorSpot(props: SpotProps) {
	const { data: me } = useMe();
	return seesAds(me) ? <Spot {...props} /> : null;
}
