import type { DeathrunRecordList } from "@hype/contracts/deathrun";
import type { LegendPlayerStats } from "@hype/contracts/legends-stats";
import type { ProfileParts } from "@hype/contracts/profile-parts";
import { cache } from "react";

import type { ServerView } from "@/components/servers/types";
import { apiGet, apiGetOrNull } from "@/lib/api";
import type { ProfileRead } from "@/lib/seo-schema-social";

export const STEAMID64_RE = /^\d{17}$/u;

/** The Legends section of the Statistics tab (#870); null when the hunt is
 * off or the profile is private to the viewer. */
export function legendStatsOf(
	steamId: string
): Promise<LegendPlayerStats | null> {
	return apiGet<LegendPlayerStats>(`/api/legends/stats/players/${steamId}`, {
		unit: "hour",
	}).catch(() => null);
}

/** Their best times on the Deathrun maps (#4164); null for a private profile. */
export function deathrunOf(
	steamId: string
): Promise<DeathrunRecordList | null> {
	return STEAMID64_RE.test(steamId)
		? apiGet<DeathrunRecordList>(
				`/api/social/profiles/${steamId}/deathrun`
			).catch(() => null)
		: Promise.resolve(null);
}

/** The chips that wrapped the header onto new rows when they came late: what
 * is missing here, its component reads itself. */
export type ProfileLate = Pick<ProfileParts, "levels" | "seasons" | "trade">;

/**
 * The profile and what its first screen shows, in one read (#1459). Null for
 * an unknown player. Request-cached: generateMetadata and the page share it.
 */
export const readProfile = cache(async (steamId: string) => {
	const answer = STEAMID64_RE.test(steamId)
		? await apiGetOrNull<ProfileRead & { parts?: ProfileParts<ServerView> }>(
				`/api/social/profiles/${steamId}`,
				{ parts: 1 }
			)
		: null;
	if (!answer) {
		return null;
	}
	const { parts = {}, ...data } = answer;
	const { levels, seasons, sponsored, trade } = parts;
	return {
		/** The year of play under the header; none for a private profile. */
		activity: parts.activity ?? null,
		/** The Titan 3 card behind the hero's "#042" chip. */
		card: parts.card ?? null,
		data,
		featured: parts.featured ?? null,
		follows: parts.follows ?? null,
		late: { levels, seasons, trade } satisfies ProfileLate,
		/** The servers they sponsor, null when there are none (#1169). */
		sponsored: sponsored?.servers.length ? sponsored : null,
	};
});
