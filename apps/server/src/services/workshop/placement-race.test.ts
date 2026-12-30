// bun test apps/server/src/services/workshop/placement-race.test.ts
// The creator changes the price while the deciding staff vote is saved
// (#6076): the pick is refused, the item keeps what staff decided on.
import { beforeEach, expect, test } from "bun:test";
import { setTimeout as sleep } from "node:timers/promises";
import { DEFAULT_DESTINATION } from "@hype/contracts/workshop-destinations";
import {
	mongoose,
	WorkshopPlacementModel,
	WorkshopSubmissionModel,
} from "@hype/db";

import {
	clearCollections,
	codeOf,
	makeUser,
	setupTestDb,
} from "../casino/test-helpers";
import { setPlacement } from "./destinations";
import { player } from "./vote-bet.fixtures";

setupTestDb("placement-race");
beforeEach(clearCollections);

const pick = (price: number) => ({
	currency: "credits" as const,
	destination: DEFAULT_DESTINATION,
	price,
});

test("a price sent while staff accept the item does not land after it", async () => {
	const ann = await makeUser();
	const { _id } = await WorkshopSubmissionModel.create({
		itemPrice: 100,
		result: "pending",
		title: "Quokka",
		type: "Item",
		userId: ann.userId,
	});
	const id = String(_id);
	await setPlacement(player(ann), id, pick(150));

	const session = await mongoose.startSession();
	try {
		session.startTransaction();
		await WorkshopSubmissionModel.updateOne(
			{ _id },
			{ $set: { result: "accepted" } },
			{ session }
		);
		const code = codeOf(setPlacement(player(ann), id, pick(999)));
		await Promise.race([code, sleep(300)]);
		await session.commitTransaction();
		expect(await code).toBe("SUBMISSION_CHANGED");
	} finally {
		await session.endSession();
	}
	const stored = await WorkshopSubmissionModel.findById(_id).lean();
	expect(stored).toMatchObject({ itemPrice: 150, result: "accepted" });
	const placement = await WorkshopPlacementModel.findOne({
		submissionId: _id,
	}).lean();
	expect(placement?.price).toBe(150);
});
