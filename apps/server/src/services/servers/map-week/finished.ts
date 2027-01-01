// What a map of the week left in the older versions of a map pool
// (titantf/titan#377): its entry is in every version saved during the week.
import { poolEntryKey } from "@hype/contracts/staff-map-pools";
import { utcWeek } from "@hype/contracts/utc-day";
import { MapWeekModel, type MapWeekRow, type mongoose } from "@hype/db";

/** What the week says of a pool when staff took its entry out by hand. */
export const STAFF_CHANGED =
	"Staff took it out or moved it, so the pool stays as it is.";

/**
 * Keys (`poolEntryKey`) of the entries a version of this pool saved at
 * `savedAt` has only because a map of the week was in the pool then, and that
 * are out again. Nothing would take them out a second time.
 */
export async function finishedWeekEntries(
	poolId: mongoose.Types.ObjectId,
	savedAt: Date,
	now = new Date()
): Promise<Set<string>> {
	const weeks = await MapWeekModel.find({
		_id: { $lte: utcWeek(savedAt) },
		"pools.poolId": poolId,
	})
		.select("pools")
		.lean<Pick<MapWeekRow, "_id" | "pools">[]>();
	const thisWeek = utcWeek(now);
	return new Set(
		weeks.flatMap(({ _id, pools }) =>
			pools
				.filter(
					(row) =>
						String(row.poolId) === String(poolId) &&
						// Not a map staff put in themselves after the week.
						row.at >= savedAt &&
						(row.state === "removed" ||
							(row.state === "had" &&
								row.message === STAFF_CHANGED &&
								_id < thisWeek))
				)
				.map(poolEntryKey)
		)
	);
}
