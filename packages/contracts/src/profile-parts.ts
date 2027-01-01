// What the first screen of a profile shows next to the profile itself. The page
// used to ask for each of them on its own, and every one of those answers
// looked the same player up again (#1459).
import type { FeaturedStatsView } from "./featured-stats";
import type { FollowCounts } from "./follows";
import type { MemberCardResponse } from "./member-card";
import type { PlayerLevelsResponse } from "./player-levels";
import type { PlayerSeasonsResponse } from "./progression";
import type { ProfileActivity } from "./social";
import type { TradeReputation } from "./trade-reputation";

/**
 * `parts` of `GET /api/social/profiles/:steamId?parts=1`. Each is the answer of
 * its own address for the same viewer, which pages still ask later. A part is
 * missing when its read failed or took too long.
 */
export interface ProfileParts<Server = unknown> {
	/** Null for a private profile. */
	activity?: ProfileActivity | null;
	card?: MemberCardResponse;
	featured?: FeaturedStatsView;
	follows?: FollowCounts;
	levels?: PlayerLevelsResponse;
	seasons?: PlayerSeasonsResponse;
	sponsored?: { servers: Server[] };
	trade?: TradeReputation;
}
