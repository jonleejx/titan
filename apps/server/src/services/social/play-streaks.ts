// Who is on a play streak right now: the fire behind avatars across the site.
//
// One list for everybody instead of a streak on every player reference. A
// streak is counted as on the profile (the year of play, profile-activity.ts)
// by the rule in @hype/contracts/play-streak (#859): a day with play adds a
// day, a missed day takes one day off, UTC. Today counts once played.
// Private profiles are left out: their play is nobody's business.
//
// A player who stopped a while ago can still be on a streak, so the whole
// year is read. Play is stored when a visit ends, so a visit past midnight
// still adds to yesterday (play-days.ts); the days before yesterday no longer
// change. They are read once a UTC day (streaksBeforeYesterday); every 5
// minutes only the play of yesterday and today is read.
import { playStreak } from "@hype/contracts/play-streak";
import { ACTIVITY_GRAPH_DAYS, type PlayStreaks } from "@hype/contracts/social";
import { ProfileModel, ServerDisconnectModel } from "@hype/db";

import { cached, STALE_MS } from "../stats/cache";
import { DAY_MS, perPlayDay } from "./play-days";

const CACHE_MS = 5 * 60_000;
/** One day of play is no streak yet (no fire at 1 day, streak-tiers.ts). */
const MIN_DAYS = 2;

const midnight = (now: Date) =>
	Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());

/** The days with play of each player, from visits that ended in (from, to]. */
const playedDays = (from: number, to: number) =>
	ServerDisconnectModel.aggregate<{ _id: string; days: number[] }>([
		{
			$match: {
				createdAt: { $gt: new Date(from), $lte: new Date(to) },
				sessionTime: { $gt: 0 },
			},
		},
		...perPlayDay(),
		{ $group: { _id: { day: "$day", steamId: "$steamId" } } },
		{ $group: { _id: "$_id.steamId", days: { $push: "$_id.day" } } },
	]).allowDiskUse(true);

/**
 * Each player's streak at the start of the UTC day before `today` (midnight),
 * from the year of play before it: what the play of yesterday and today builds
 * on. Players at 0 are left out.
 */
export async function streaksBeforeYesterday(
	today: number
): Promise<Map<string, number>> {
	const oldest = today - (ACTIVITY_GRAPH_DAYS - 1) * DAY_MS;
	const yesterday = (today - DAY_MS) / DAY_MS;
	// Up to today: a visit that ended yesterday can have begun the day before.
	const rows = await playedDays(oldest, today);
	const streaks = new Map<string, number>();
	for (const row of rows) {
		const { current } = playStreak(
			row.days.filter((day) => day >= oldest / DAY_MS && day < yesterday),
			yesterday
		);
		if (current > 0) {
			streaks.set(row._id, current);
		}
	}
	return streaks;
}

/** The streaks at `now`, by SteamID64, on top of the streaks before yesterday. */
export async function countPlayStreaks(
	now = new Date(),
	before?: Promise<Map<string, number>>
): Promise<PlayStreaks> {
	const today = midnight(now);
	const [base, recent] = await Promise.all([
		before ?? streaksBeforeYesterday(today),
		playedDays(today - DAY_MS, today + DAY_MS),
	]);
	const day = today / DAY_MS;
	const played = new Map(recent.map((row) => [row._id, row.days]));
	const lit = new Map<string, number>();
	for (const steamId of new Set([...base.keys(), ...played.keys()])) {
		const days = played.get(steamId) ?? [];
		const kept = base.get(steamId) ?? 0;
		// The rule of playStreak: yesterday adds a day or takes one off, today
		// is no miss while it is still empty.
		const streak =
			(days.includes(day - 1) ? kept + 1 : Math.max(0, kept - 1)) +
			(days.includes(day) ? 1 : 0);
		if (streak >= MIN_DAYS) {
			lit.set(steamId, streak);
		}
	}
	const visible = await ProfileModel.find({
		"settings.privateProfile": { $ne: true },
		steamId: { $in: [...lit.keys()] },
	})
		.select("steamId")
		.lean();
	const streaks: Record<string, number> = {};
	for (const { steamId } of visible) {
		const days = steamId ? lit.get(steamId) : undefined;
		if (steamId && days) {
			streaks[steamId] = days;
		}
	}
	return { streaks };
}

interface Base {
	today: number;
	value: Promise<Map<string, number>>;
}

/** Read once per UTC day (see streaksBeforeYesterday). */
let base: Base | null = null;

function baseFor(today: number): Promise<Map<string, number>> {
	if (base?.today === today) {
		return base.value;
	}
	const entry: Base = { today, value: streaksBeforeYesterday(today) };
	base = entry;
	entry.value.catch(() => {
		// A failed read is tried again on the next refresh.
		if (base === entry) {
			base = null;
		}
	});
	return entry.value;
}

/**
 * GET /api/social/streaks: the same list for everybody, at most 5 minutes
 * old. Just after UTC midnight the last list is still served while the new
 * day's year of play is read.
 */
export const playStreaks = (): Promise<PlayStreaks> =>
	cached(
		"social:play-streaks",
		CACHE_MS,
		() => {
			const now = new Date();
			return countPlayStreaks(now, baseFor(midnight(now)));
		},
		STALE_MS
	);
