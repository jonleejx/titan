// A removed vote takes no decision any more. Staff still open its page, so they
// could accept or close it, and its creator heard of a vote that is gone.
import { VoteModel } from "@hype/db";

import { type ClientSession, type ObjectId, WorkshopError } from "./common";

/**
 * Refuses a removed vote. Read in the transaction that decides: a removal at
 * the same moment writes the vote too, so one of the two runs again.
 */
export async function assertNotRemoved(
	voteId: ObjectId,
	session: ClientSession
): Promise<void> {
	const there = await VoteModel.exists({
		_id: voteId,
		deleted: { $ne: true },
	}).session(session);
	if (!there) {
		throw new WorkshopError(409, "VOTE_REMOVED", "This vote was removed.");
	}
}
