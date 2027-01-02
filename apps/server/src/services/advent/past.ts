// The last Advent Calendar once its wall has come down (#6997): when it ran and
// what came of it. `/advent` shows this until the next calendar is made.
import type { AdventPast } from "@hype/contracts/advent";
import { AdventCalendarModel, AdventClaimModel } from "@hype/db";

import { cached } from "../stats/cache";
import type { CalendarDoc } from "./calendar";
import { firstDate, lastDate } from "./rules";

/** A finished calendar does not change; the count is kept for an hour. */
const TOTALS_MS = 3_600_000;
/** Claim rows of doors: the keepsake is stored as day 0. */
const DOORS = { $gt: 0 } as const;

type Totals = Pick<AdventPast, "doorsOpened" | "finished" | "players">;

async function countTotals(cal: CalendarDoc): Promise<Totals> {
	const [row] = await AdventClaimModel.aggregate<Totals>([
		{ $match: { day: DOORS, year: cal.year } },
		{ $group: { _id: "$userId", opened: { $sum: 1 } } },
		{
			$group: {
				_id: null,
				doorsOpened: { $sum: "$opened" },
				finished: {
					$sum: { $cond: [{ $gte: ["$opened", cal.doors.length] }, 1, 0] },
				},
				players: { $sum: 1 },
			},
		},
		{ $project: { _id: 0 } },
	]);
	return row ?? { doorsOpened: 0, finished: 0, players: 0 };
}

/** The last calendar that is over at `now`; undefined before the first one. */
export async function pastAdvent(
	userId: string | null,
	now: Date
): Promise<AdventPast | undefined> {
	const cal = await AdventCalendarModel.findOne({ closesAt: { $lte: now } })
		.sort({ closesAt: -1 })
		.lean<CalendarDoc>();
	if (!cal) {
		return;
	}
	const [totals, viewerOpened] = await Promise.all([
		cached(`advent-past:${cal.year}`, TOTALS_MS, () => countTotals(cal)),
		userId
			? AdventClaimModel.countDocuments({ day: DOORS, userId, year: cal.year })
			: null,
	]);
	return {
		...totals,
		firstDate: firstDate(cal),
		lastDate: lastDate(cal),
		viewerOpened,
		year: cal.year,
	};
}
