// The lottery page asks for the lowest free number every 5 seconds for each
// visitor, and each call read all sold tickets of the round (titantf/titan#6983).
import { beforeEach, expect, spyOn, test } from "bun:test";

import { LotteryTicketModel } from "@hype/db";

import { ensureOpenLottery } from "./lottery";
import { lowestGap } from "./lottery-reads";
import {
	clearCollections,
	makeUser,
	type Oid,
	setupTestDb,
} from "./test-helpers";

setupTestDb("lottery_lowest_gap");
beforeEach(clearCollections);

async function sell(lotteryId: Oid, numbers: number[]) {
	const user = await makeUser();
	await LotteryTicketModel.insertMany(
		numbers.map((ticket) => ({
			lotteryId,
			steamId: user.steamId,
			ticket,
			userId: user.userId,
		}))
	);
}

test("the lowest free number moves up as the numbers below it sell", async () => {
	const { _id } = await ensureOpenLottery();
	expect(await lowestGap(_id)).toBe(0);
	await sell(_id, [3, 9]);
	expect(await lowestGap(_id)).toBe(0);
	await sell(_id, [1, 2]);
	expect(await lowestGap(_id)).toBe(3);
	await sell(_id, [5]);
	expect(await lowestGap(_id)).toBe(3);
	await sell(_id, [4]);
	expect(await lowestGap(_id)).toBe(5);
	await sell(_id, [6, 7, 8]);
	expect(await lowestGap(_id)).toBe(9);
	expect(await lowestGap(_id)).toBe(9);
});

test("tickets below the last answer are not read again", async () => {
	const { _id } = await ensureOpenLottery();
	await sell(_id, [1, 2, 3, 4, 7]);
	expect(await lowestGap(_id)).toBe(4);
	const read = spyOn(LotteryTicketModel, "aggregate");
	try {
		await sell(_id, [5]);
		expect(await lowestGap(_id)).toBe(5);
		expect(read).toHaveBeenCalledTimes(1);
		expect(read.mock.calls[0]?.[0]?.[0]).toEqual({
			$match: { lotteryId: _id, ticket: { $gt: 4, $lte: 7 } },
		});
	} finally {
		read.mockRestore();
	}
});

test("another lottery starts from its own tickets", async () => {
	const first = await ensureOpenLottery();
	await sell(first._id, [1, 2, 3]);
	expect(await lowestGap(first._id)).toBe(3);
	await clearCollections();
	const next = await ensureOpenLottery();
	await sell(next._id, [1, 5]);
	expect(await lowestGap(next._id)).toBe(1);
});
