// The contract that hatches a pet egg (#5430) next to the contracts of the
// board: it takes no place, has no time limit, fee or reward, counts like any
// other, and is gone at its end with the egg ready.
//
// Run: bun test src/services/game/challenges-contracts/hatch-contracts.test.ts
import { beforeEach, describe, expect, test } from "bun:test";
import { SPECIAL_EGGS } from "@hype/contracts/pets/special-eggs";
import {
	ContractModel,
	ContractRunModel,
	ContractTaskModel,
	LawModuleModel,
	LedgerEntryModel,
	mongoose,
	NotificationModel,
	PetIncubationModel,
} from "@hype/db";
import { withTransaction } from "@hype/db/lib/tx";
import {
	CONTRACTS_EGG_READY_NOTICE,
	ContractsSectionSchema,
} from "@hype/game-contract";

import { heldContracts } from "../../progression/hub/hub-runs";
import { myContracts } from "../../progression/my-contracts";
import {
	A,
	counters,
	credits,
	DAY,
	dataOf,
	emit,
	type Id,
	items,
	join,
	sectionOf,
	setupSuite,
	suite,
} from "./challenges-contracts.fixtures";
import { sweepOverdueContracts } from "./contract-sweep";
import {
	endHatchContract,
	finishedHatchContract,
	hatchRunViews,
	startHatchContract,
} from "./hatch-contracts";

setupSuite();

const EGG = "contractPocket";

beforeEach(async () => {
	await PetIncubationModel.deleteMany({});
	await LawModuleModel.insertMany([
		{ code: "kill" },
		{ code: "capture_point" },
		{ code: "damage_tank" },
	]);
});

/** An egg that waits for its contract, as the incubator starts it. */
async function startedEgg(at = new Date()) {
	const userId = await join(A, 100_000);
	const runId = await withTransaction(async (session) => {
		const run = await startHatchContract(
			{ steamId: A, userId },
			EGG,
			at,
			session
		);
		await PetIncubationModel.create(
			[
				{
					egg: EGG,
					itemId: new mongoose.Types.ObjectId(),
					kind: "contract",
					runId: run,
					startedAt: at,
					steamId: A,
					userId,
				},
			],
			{ session }
		);
		return run;
	});
	return { runId, userId };
}

async function gameList() {
	const snap = await suite.sim.snapshot(A, { sections: ["contracts"] });
	return ContractsSectionSchema.parse(sectionOf(snap, "contracts")).list;
}

async function taskIds(runId: Id) {
	const tasks = await ContractTaskModel.find({ runId }).lean();
	const of = (goal: number) =>
		String(tasks.find((task) => task.goal === goal)?._id);
	return { kills: of(60), points: of(5) };
}

describe("a hatch contract", () => {
	test("is one contract for every player, out of the board", async () => {
		const { runId, userId } = await startedEgg();
		await withTransaction((session) => endHatchContract(runId, session));
		const again = await withTransaction((session) =>
			startHatchContract({ steamId: A, userId }, EGG, new Date(), session)
		);
		expect(String(again)).not.toBe(String(runId));
		const contracts = await ContractModel.find().lean();
		expect(contracts).toHaveLength(1);
		expect(contracts[0]).toMatchObject({ enabled: false, kind: "egg" });
	});

	test("is in the game with its rules, and takes no place", async () => {
		const { runId } = await startedEgg();
		const [shown] = await gameList();
		expect(shown).toMatchObject({
			category: "egg",
			name: "Pocket Protector",
			rewards: [],
			runId: String(runId),
		});
		expect(shown?.tasks).toHaveLength(2);
		for (const task of shown?.tasks ?? []) {
			expect(task.filter).toBeTruthy();
		}
	});

	test("counts on a game server and leaves a ready egg, once", async () => {
		const { runId, userId } = await startedEgg();
		const { kills, points } = await taskIds(runId);
		counters(A, { [`contract:${runId}:${points}`]: 2 });
		await suite.sim.flush();
		const views = await hatchRunViews([{ egg: EGG, runId }]);
		expect(views.get(String(runId))?.tasks.map((t) => t.progress)).toEqual([
			0, 2,
		]);
		// The rest: as if it was played before.
		await ContractTaskModel.updateOne(
			{ _id: kills },
			{ $set: { progress: 59 } }
		);
		counters(A, {
			[`contract:${runId}:${kills}`]: 1,
			[`contract:${runId}:${points}`]: 3,
		});
		const before = { credits: await credits(A), items: await items(A) };
		const done = await suite.sim.flush({ duplicate: true });
		const notices = done.responses[0]?.body?.notices ?? [];
		const ready = notices.find((n) => n.kind === CONTRACTS_EGG_READY_NOTICE);
		expect(dataOf<{ egg: string }>(ready).egg).toBe(SPECIAL_EGGS[EGG].name);
		expect(notices.map((n) => n.kind)).not.toContain("contracts.completed");

		const egg = await PetIncubationModel.findOne({ userId }).lean();
		expect(egg?.state).toBe("growing");
		expect(egg?.readyAt).toBeTruthy();
		expect(egg?.runId).toBeUndefined();
		expect(await ContractRunModel.countDocuments()).toBe(0);
		expect(await ContractTaskModel.countDocuments({ runId })).toBe(0);
		expect(await NotificationModel.countDocuments()).toBe(1);
		expect(await gameList()).toEqual([]);
		// It gives nothing by itself.
		expect({ credits: await credits(A), items: await items(A) }).toEqual(
			before
		);
		expect(finishedHatchContract(EGG).tasks.map((t) => t.progress)).toEqual([
			60, 5,
		]);
	});

	test("never runs out and never costs a fee", async () => {
		await startedEgg(new Date(Date.now() - 90 * DAY));
		const ledger = await LedgerEntryModel.countDocuments();
		expect(await sweepOverdueContracts()).toMatchObject({
			expired: 0,
			marked: 0,
		});
		expect(await ContractRunModel.countDocuments({ status: "active" })).toBe(1);
		expect(await LedgerEntryModel.countDocuments()).toBe(ledger);
	});

	test("cannot be dropped in the game: the egg is taken back instead", async () => {
		const { runId } = await startedEgg();
		const drop = await emit(
			"contracts.abandon",
			A,
			{ runId: String(runId) },
			true
		);
		expect(drop.result?.code).toBe("HATCH_CONTRACT");
		expect(await ContractRunModel.countDocuments({ status: "active" })).toBe(1);
	});

	test("is on the Contracts page without a time limit or a fee", async () => {
		const { runId, userId } = await startedEgg();
		const { cards } = await heldContracts(userId, new Date());
		expect(cards).toHaveLength(1);
		expect(cards[0]).toMatchObject({
			deadline: null,
			dropFeeCents: null,
			graceEndsAt: null,
			id: String(runId),
			kind: "egg",
			rewards: [],
			timeLimitSeconds: null,
		});
		expect(cards[0]?.wantId).toBeUndefined();
		// The phone app shows a deadline for every contract, this one has none.
		expect(await myContracts(String(userId))).toEqual([]);
	});

	test("the robot egg has a contract that can be started too", async () => {
		const userId = await join(A);
		const runId = await withTransaction((session) =>
			startHatchContract(
				{ steamId: A, userId },
				"contractRobot",
				new Date(),
				session
			)
		);
		const tasks = await ContractTaskModel.find({ runId }).lean();
		expect(tasks.map((t) => t.goal).sort((a, b) => a - b)).toEqual([
			200, 25_000,
		]);
	});
});
