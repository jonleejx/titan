// The UTC days a visit to a game server was played on. A visit is stored once,
// when it ends (ServerDisconnect): one from 23:00 to 00:30 is play on both
// days, not only on the day it ended. One rule for the fire behind avatars
// (play-streaks.ts) and the profile's activity graph (profile-activity.ts):
// the two always say the same (#4355).
import type { mongoose } from "@hype/db";

export const DAY_MS = 86_400_000;

/**
 * Aggregation stages after a $match on ServerDisconnect: one row per visit and
 * UTC day it was played on, `{ day, ms, steamId }`, `day` as in `dayNumber` of
 * @hype/contracts/play-streak. A visit counts for 24 hours at most, so it is
 * on two days at most; one without any time is on the day it ended, with 0.
 */
export const perPlayDay = (): mongoose.PipelineStage[] => [
	{
		$project: {
			// A visit that ends at 00:00 sharp was all on the day before.
			day: {
				$floor: {
					$divide: [{ $subtract: [{ $toLong: "$createdAt" }, 1] }, DAY_MS],
				},
			},
			end: { $toLong: "$createdAt" },
			length: {
				$min: [{ $multiply: [{ $ifNull: ["$sessionTime", 0] }, 1000] }, DAY_MS],
			},
			steamId: 1,
		},
	},
	{
		$project: {
			parts: {
				$let: {
					in: {
						$concatArrays: [
							[{ day: "$day", ms: { $min: ["$length", "$$sinceMidnight"] } }],
							{
								$cond: [
									{ $gt: ["$length", "$$sinceMidnight"] },
									[
										{
											day: { $subtract: ["$day", 1] },
											ms: { $subtract: ["$length", "$$sinceMidnight"] },
										},
									],
									[],
								],
							},
						],
					},
					vars: {
						sinceMidnight: {
							$subtract: ["$end", { $multiply: ["$day", DAY_MS] }],
						},
					},
				},
			},
			steamId: 1,
		},
	},
	{ $unwind: "$parts" },
	{ $project: { day: "$parts.day", ms: "$parts.ms", steamId: 1 } },
];
