// When a special egg (#5430) is ready, its player is told once. An incubator egg
// is found by the pet-breeding job; a contract egg is told by the code that
// counts its contract, in the transaction that finishes it.
import {
	SPECIAL_EGGS,
	type SpecialEggKey,
} from "@hype/contracts/pets/special-eggs";
import { type mongoose, PetIncubationModel } from "@hype/db";
import { withTransaction } from "@hype/db/lib/tx";

import { notify } from "../../core/notifications";
import type { ClientSession } from "../items";

interface ToldRow {
	egg: SpecialEggKey;
	userId: mongoose.Types.ObjectId;
}

const tell = ({ egg, userId }: ToldRow, session: ClientSession) =>
	notify(
		{
			category: "items",
			href: "/pets/incubator",
			message: `Your ${SPECIAL_EGGS[egg].name} is ready to hatch.`,
			recipientId: userId,
			title: "Your egg is ready",
			type: "pets.eggReady",
		},
		session
	);

/**
 * The contract of an egg is finished: it can hatch from `at` on. The caller
 * deletes the run in the same transaction, so the egg forgets it. Returns the
 * egg, or null when none waits for this run.
 */
export async function eggContractDone(
	runId: mongoose.Types.ObjectId,
	at: Date,
	session: ClientSession
): Promise<SpecialEggKey | null> {
	const row = await PetIncubationModel.findOneAndUpdate(
		{ runId, state: "growing" },
		{ $set: { noticeAt: at, readyAt: at }, $unset: { runId: 1 } },
		{ session }
	).lean<ToldRow>();
	if (!row) {
		return null;
	}
	await tell(row, session);
	return row.egg;
}

/** Tell every player whose incubator egg is ready, once. Returns how many. */
export async function tellReadyIncubators(
	signal: AbortSignal,
	now = new Date()
): Promise<number> {
	const tellOne = () =>
		withTransaction(async (session) => {
			const row = await PetIncubationModel.findOneAndUpdate(
				{ noticeAt: null, readyAt: { $lte: now }, state: "growing" },
				{ $set: { noticeAt: now } },
				{ session }
			).lean<ToldRow>();
			if (!row) {
				return false;
			}
			await tell(row, session);
			return true;
		});
	let told = 0;
	// biome-ignore lint/performance/noAwaitInLoops: one egg and its notification at a time
	while (!signal.aborted && (await tellOne())) {
		told += 1;
	}
	return told;
}
