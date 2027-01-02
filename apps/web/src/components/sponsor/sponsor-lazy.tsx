"use client";

import dynamic from "next/dynamic";

/** In the first HTML of a page that has a line; no code for one without. */
export const SponsorSpotLazy = dynamic(() =>
	import("@/components/sponsor/sponsor-spot").then((m) => m.SponsorSpot)
);
