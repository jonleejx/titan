import type { PageSponsorSurface } from "@hype/contracts/sponsor-lines";
import { SponsorSpot } from "@hype/site/components/sponsor/sponsor-spot";
import { QueryClientProvider } from "@tanstack/react-query";

import { useAccount } from "../lib/queries";
import { siteQueries } from "../site/queries";

/**
 * The website's sponsor line (titantf/titan#953) on Home or in the sidebar,
 * the same booking as on titan.tf. Signed out there is never one, so nothing
 * is asked; another account reads it again.
 */
export function SponsorSlot({ surface }: { surface: PageSponsorSurface }) {
	const steamId = useAccount().data?.user.steamId;
	return steamId ? (
		<QueryClientProvider client={siteQueries}>
			<SponsorSpot key={steamId} place="launcher" surface={surface} />
		</QueryClientProvider>
	) : null;
}
