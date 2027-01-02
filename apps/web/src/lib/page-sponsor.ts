import { INGAME_HEADER } from "@hype/contracts/ingame";
import type {
	PageSponsorSurface,
	SponsorLine,
	SponsorSlots,
} from "@hype/contracts/sponsor-lines";
import { cookies, headers } from "next/headers";

import { apiGetPublicOrNull } from "@/lib/api";
import { CLOSED_SPONSORS_COOKIE, openSponsorLine } from "@/lib/closed-sponsors";
import { seesAds } from "@/lib/sees-ads";
import { getMe } from "@/lib/session";

/**
 * The sponsor line this request gets in one place of the website
 * (titantf/titan#953), or null: nothing booked, closed by the player, or a
 * viewer who sees no ads. The game's own panel has the line in its chat.
 */
export async function pageSponsor(
	surface: PageSponsorSurface
): Promise<SponsorLine | null> {
	const [me, asked, jar] = await Promise.all([getMe(), headers(), cookies()]);
	if (!seesAds(me) || asked.get(INGAME_HEADER) === "1") {
		return null;
	}
	// A page never fails for its ad.
	const slots = await apiGetPublicOrNull<SponsorSlots>(
		"/api/chat/sponsor/slots"
	).catch(() => null);
	return openSponsorLine(
		slots?.[surface],
		jar.get(CLOSED_SPONSORS_COOKIE)?.value
	);
}
