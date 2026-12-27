// What happens to the pet stadiums by itself (#3613): the hours are counted,
// hungry pets go home, and a day that is over is paid, once.

import type { mongoose } from "@hype/db";
import { PetStadiumDayModel, PetStadiumModel } from "@hype/db";
import { withTransaction } from "@hype/db/lib/tx";
import { credit } from "@hype/db/lib/wallet";

import { logEvent } from "../../../lib/request-log";
import { tellPaid } from "./stadium-notices";
import {
	payDay,
	saveStadium,
	settleStadium,
	takeStadium,
} from "./stadium-state";

const BATCH = 500;
/** A day is paid this long after it ended, when its last hours are counted. */
const PAY_WAIT_MS = 10 * 60_000;

/** Bring every stadium up to date that has something due. */
export async function settleDueStadiums(
	signal: AbortSignal,
	now = new Date()
): Promise<number> {
	const due = await PetStadiumModel.find(
		{ dueAt: { $lte: now, $type: "date" } },
		{ map: 1 }
	)
		.sort({ dueAt: 1 })
		.limit(BATCH)
		.lean<{ map: string }[]>();
	let done = 0;
	for (const { map } of due) {
		if (signal.aborted) {
			break;
		}
		try {
			// biome-ignore lint/performance/noAwaitInLoops: one stadium at a time
			await withTransaction(async (session) => {
				const stadium = await takeStadium(map, session);
				if (stadium) {
					await settleStadium(stadium, now, session);
					await saveStadium(stadium, session);
				}
			});
			done += 1;
		} catch (error) {
			// One that fails must not hold up the others; the next run tries again.
			logEvent("error", { action: "pets.stadium_settle_failed", map }, error);
		}
	}
	return done;
}

/** Pay every day that is over. The change of `open` pays it once. */
export async function payStadiumDays(
	signal: AbortSignal,
	now = new Date()
): Promise<number> {
	const today = payDay(new Date(now.getTime() - PAY_WAIT_MS));
	const payOne = () =>
		withTransaction(async (session) => {
			const row = await PetStadiumDayModel.findOneAndUpdate(
				{ day: { $lt: today }, open: true },
				{ $set: { open: false } },
				{ session }
			).lean<{
				_id: mongoose.Types.ObjectId;
				cents: number;
				day: string;
				userId: mongoose.Types.ObjectId;
			}>();
			if (!row) {
				return false;
			}
			if (row.cents > 0) {
				await credit(row.userId, "credits", row.cents, {
					meta: { day: row.day },
					reason: "inventory.pet-stadium",
					ref: { id: row._id, type: "PetStadiumDay" },
					session,
				});
				await tellPaid(row.userId, row.cents, session);
			}
			return true;
		});
	let paid = 0;
	// biome-ignore lint/performance/noAwaitInLoops: one player's day at a time
	while (!signal.aborted && (await payOne())) {
		paid += 1;
	}
	return paid;
}
