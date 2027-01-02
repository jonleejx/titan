import type { PageSponsorSurface } from "@hype/contracts/sponsor-lines";

import { pageSponsor } from "@/lib/page-sponsor";

import { SponsorSpotLazy } from "./sponsor-lazy";

/** The sponsor line of a page, in its first HTML (titantf/titan#953). */
export async function PageSponsor({
	surface,
}: {
	surface: Exclude<PageSponsorSurface, "sidebar">;
}) {
	const line = await pageSponsor(surface);
	return line ? <SponsorSpotLazy initial={line} surface={surface} /> : null;
}
