"use client";

// What the tabs of a profile read for themselves on a signed-out first visit
// (lib/profile-visit.ts), once they are near the screen (#4196). On any other
// visit the server read it with the page.
import type { PlayerRunsSummary } from "@hype/contracts/mission-runs";
import type { PlayerMissionTimes } from "@hype/contracts/mission-times";
import { useQuery } from "@tanstack/react-query";

import { PROFILE_READ } from "@/components/social/feed-posts";
import type { FeedPage } from "@/components/social/types";
import { api } from "@/lib/api-client";

import { ActivityFeedChunk, FeedLoading } from "./feed-chunk";
import { useScrolled } from "./use-scrolled";

/**
 * Their finished MvM runs added up: `read` with the page, else read here once
 * `wanted`; null until then, or without an answer.
 */
export function useRuns(
	steamId: string,
	read: PlayerRunsSummary | null,
	wanted: boolean
): PlayerRunsSummary | null {
	const { data } = useQuery({
		enabled: wanted && read === null,
		queryFn: () =>
			api.get<PlayerMissionTimes>(`/api/social/profiles/${steamId}/missions`),
		queryKey: ["social", "profile-missions", steamId],
		staleTime: Number.POSITIVE_INFINITY,
	});
	return read ?? data?.runs ?? null;
}

/**
 * The Activity tab with the same first posts the server would have read. When
 * they do not come, the feed asks once more and says what is wrong. They are
 * read from the first scroll on, with the feed's code: on a phone they stand
 * above the side column and must be here before the reader is (#5182).
 */
export function LateFeed({
	near,
	steamId,
}: {
	near: boolean;
	steamId: string;
}) {
	const scrolled = useScrolled();
	const { data, error } = useQuery({
		enabled: near || scrolled,
		queryFn: () => {
			// When it fails, the feed's own place says so.
			import("@/components/social/feed").catch(() => undefined);
			return api.get<FeedPage>("/api/social/feed", {
				author: steamId,
				limit: PROFILE_READ,
				scope: "all",
			});
		},
		queryKey: ["social", "profile-first-posts", steamId],
		staleTime: Number.POSITIVE_INFINITY,
	});
	return data || error ? (
		<ActivityFeedChunk author={steamId} initial={data} />
	) : (
		<FeedLoading />
	);
}
