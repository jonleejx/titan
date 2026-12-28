// A level reached by XP outside the reward kernel (farm crops, Daily Games,
// Fort Fortune maps, legends tiers) pays its credits and its chest, once.
import { describe, expect, test } from "bun:test";
import { farmCrop } from "@hype/contracts/farm-catalog";
import {
	FarmPlotModel,
	InventoryItemModel,
	LedgerEntryModel,
	mongoose,
	ProfileModel,
} from "@hype/db";
import { withTransaction } from "@hype/db/lib/tx";

import {
	A,
	joined,
	profileOf,
	seedChests,
	setupEconomyTests,
	simServer,
} from "../game/economy/economy.fixtures";
import { grantProfileXp } from "./grant-xp";
import { calculateLevel } from "./level";

setupEconomyTests();

/** Level 2 starts at 2,000 XP. */
const BEFORE_LEVEL_2 = 1999;

const setScore = (score: number) =>
	ProfileModel.updateOne({ steamId: A }, { $set: { score } });

async function playerWith(score: number) {
	await seedChests();
	await joined(await simServer(), A);
	await setScore(score);
	return (await profileOf(A))?.userId as mongoose.Types.ObjectId;
}

const harvestLine = () => ({
	reason: "farm.harvest",
	ref: { id: new mongoose.Types.ObjectId(), type: "FarmHarvest" },
});

const earn = (
	userId: mongoose.Types.ObjectId,
	xp: number,
	line: Parameters<typeof grantProfileXp>[2] = harvestLine()
) => withTransaction((session) => grantProfileXp(userId, xp, line, session));

const chestsOf = (userId: mongoose.Types.ObjectId) =>
	InventoryItemModel.countDocuments({ userId });

describe("grantProfileXp", () => {
	test("the level it reaches pays credits and a chest, once", async () => {
		const userId = await playerWith(BEFORE_LEVEL_2);
		const line = harvestLine();
		expect(await earn(userId, 15, line)).toBe(15);
		expect(await chestsOf(userId)).toBe(1);
		const rows = await LedgerEntryModel.find({ userId }).lean();
		expect(rows.map((r) => [r.currency, r.reason, r.refType])).toEqual([
			["credits", "site:levelUp", "FarmHarvest"],
		]);
		expect(String(rows[0]?.refId)).toBe(String(line.ref.id));
		const credits = (await profileOf(A))?.credits ?? 0;
		expect(credits).toBeGreaterThanOrEqual(100);

		// More XP inside the same level pays nothing more.
		await earn(userId, 15);
		expect(await chestsOf(userId)).toBe(1);
		expect((await profileOf(A))?.credits).toBe(credits);
	});

	test("XP that crosses several levels pays every one of them", async () => {
		const userId = await playerWith(BEFORE_LEVEL_2);
		await earn(userId, 2001);
		const levels = calculateLevel(BEFORE_LEVEL_2 + 2001) - 1;
		expect(levels).toBe(3);
		expect(await chestsOf(userId)).toBe(levels);
		expect((await profileOf(A))?.credits).toBeGreaterThanOrEqual(100 * levels);
	});

	test("XP that reaches no level pays only the XP", async () => {
		const userId = await playerWith(100);
		await earn(userId, 15);
		expect((await profileOf(A))?.score).toBe(115);
		expect(await chestsOf(userId)).toBe(0);
		expect(await LedgerEntryModel.countDocuments({ userId })).toBe(0);
	});
});

test("a harvest in game pays the level it reaches and says so, once", async () => {
	await seedChests();
	const sim = await simServer();
	await joined(sim, A);
	sim.emit("farm.plant", A, { cropId: "squash" }, { immediate: true });
	await sim.flush();
	await FarmPlotModel.updateOne(
		{ steamId: A },
		{ $set: { "crops.0.water": farmCrop("squash").water } }
	);
	await setScore(BEFORE_LEVEL_2);

	sim.emit("farm.harvest", A, {}, { immediate: true });
	const { responses } = await sim.flush({ dropResponse: true });
	await sim.drain();
	const notices = responses.flatMap((r) => r.body?.notices ?? []);
	const about = (kind: string) =>
		notices.filter((n) => n.kind === kind).map((n) => n.data);
	expect(about("economy.levelUp")).toEqual([{ from: 1, level: 2 }]);
	expect(about("economy.levelReward")).toMatchObject([
		{ chests: [{ qty: 1 }], from: 1, level: 2, levels: 1 },
	]);
	expect(
		await LedgerEntryModel.countDocuments({ reason: "game:levelUp" })
	).toBe(1);
});
