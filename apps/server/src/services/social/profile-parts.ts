// A profile with the parts of its first screen, in one answer. Nearly every
// profile is opened signed out and once, so a cache does not help: what does is
// to read the player one time and not for each part again (#1459).
import type { ProfileParts } from "@hype/contracts/profile-parts";
import { log } from "evlog";

import { inTime } from "../../lib/in-time";
import { reputationOf } from "../market/trade-reputation";
import { seasonsOfProfile } from "../progression/seasons/standing";
import { sponsoredServers } from "../servers/server-list";
import { featuredStatsOf } from "./featured-stats";
import { countsOfProfile } from "./follow-lists";
import { cardOfProfile } from "./member-card";
import { levelsOfProfile } from "./player-levels";
import { profileActivity } from "./profile-activity";
import { canViewProfile, loadProfileDoc, pageOfProfile } from "./profiles";
import type { Viewer } from "./viewer";

/**
 * The page waits this long for what the browser can read later itself: the
 * level chips, the season badges and the trade score.
 */
const WAIT_MS = 400;

/** A part, or undefined when it fails: the profile shows without it. */
async function part<T>(
	name: keyof ProfileParts,
	read: Promise<T>
): Promise<T | undefined> {
	try {
		return await read;
	} catch (error) {
		log.warn({
			action: "social.profile_part",
			error: error instanceof Error ? error.message : String(error),
			phase: name,
		});
	}
}

const bodyOf = async <T>(read: Promise<{ body: T }>): Promise<T> =>
	(await read).body;

/**
 * `getProfilePage` and its `parts`, each with the privacy rules of its own
 * address. Throws 404 for an unknown player.
 */
export async function profileWithParts(steamId: string, viewer: Viewer | null) {
	const profile = await loadProfileDoc(steamId);
	const days = canViewProfile(profile, viewer)
		? profileActivity(steamId)
		: undefined;
	const late = <T>(name: keyof ProfileParts, read: Promise<T>) =>
		part(name, inTime(read, WAIT_MS));
	const [
		page,
		activity,
		card,
		featured,
		follows,
		levels,
		seasons,
		servers,
		trade,
	] = await Promise.all([
		pageOfProfile(profile, viewer),
		days ? part("activity", days) : null,
		part("card", cardOfProfile(profile)),
		part("featured", bodyOf(featuredStatsOf(profile, viewer, days))),
		part("follows", countsOfProfile(profile, viewer)),
		late("levels", bodyOf(levelsOfProfile(steamId, profile, viewer))),
		late("seasons", bodyOf(seasonsOfProfile(steamId, profile, viewer))),
		part("sponsored", sponsoredServers(steamId)),
		late("trade", reputationOf(profile.userId)),
	]);
	const parts = {
		activity,
		card,
		featured,
		follows,
		levels,
		seasons,
		sponsored: servers && { servers },
		trade,
	} satisfies ProfileParts;
	return { ...page, parts };
}
