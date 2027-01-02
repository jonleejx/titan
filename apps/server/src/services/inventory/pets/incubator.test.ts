// Special pet eggs (#5430): a started egg is out of reach of every trade, it
// hatches once and only when it is ready by our clock, each kind has one place,
// and taking one back loses its time but never the egg.
//
// Run: bun test src/services/inventory/pets/incubator.test.ts
import { beforeEach, describe, expect, test } from "bun:test";
import { PET_EGG_ITEM_TYPE } from "@hype/contracts/pets";
import { SPECIAL_EGG_POOLS } from "@hype/contracts/pets/egg-pools";
import type { StartedEgg } from "@hype/contracts/pets/incubator-api";
import { petIncubatorResponseSchema } from "@hype/contracts/pets/incubator-schemas";
import {
	incubatedAt,
	SPECIAL_EGG_KEYS,
	SPECIAL_EGGS,
	type SpecialEggKey,
	specialEggFunction,
} from "@hype/contracts/pets/special-eggs";
import {
	ContractRunModel,
	ContractTaskModel,
	InventoryItemModel,
	LawModuleModel,
	type mongoose,
	NotificationModel,
	PetIncubationModel,
} from "@hype/db";
import { withTransaction } from "@hype/db/lib/tx";

import { endHatchContract } from "../../game/challenges-contracts/hatch-contracts";
import { createListing } from "../../market/listings";
import {
	actor,
	giveCopy,
	makePlayer,
	makeStoreItem,
	type Player,
	sendTrade,
	serialOfRow,
	setupHistoryDb,
} from "../history-test-helpers";
import { hatchEgg } from "./hatch";
import { hatchStartedEgg, startEgg, takeEggBack } from "./incubator";
import { eggContractDone, tellReadyIncubators } from "./incubator-ready";
import { myIncubator } from "./incubator-views";

setupHistoryDb();

const NOW = new Date("2027-01-02T12:00:00Z");
/** When a Rare Incubator Egg that starts now is ready: 12 hours. */
const READY = new Date("2027-01-03T00:00:00Z");

let player: Player;

beforeEach(async () => {
	player = await makePlayer("keeper");
	const codes = SPECIAL_EGG_KEYS.flatMap((key) => {
		const egg = SPECIAL_EGGS[key];
		return egg.kind === "contract"
			? egg.contract.tasks.map(({ module }) => module)
			: [];
	});
	await LawModuleModel.insertMany(
		[...new Set(codes)].map((code) => ({ code }))
	);
});

/** One copy of a special egg for the player; its inventory id. */
async function give(key: SpecialEggKey = "incubatorRare"): Promise<string> {
	const item = await makeStoreItem({
		function: specialEggFunction(key),
		name: SPECIAL_EGGS[key].name,
		type: PET_EGG_ITEM_TYPE,
	});
	return (await giveCopy(player, item._id)).id;
}

const start = async (key?: SpecialEggKey, now = NOW): Promise<StartedEgg> =>
	(await startEgg(player, await give(key), now)).egg;

const rows = () => InventoryItemModel.find({ userId: player.userId }).lean();

const growing = () =>
	PetIncubationModel.countDocuments({
		state: "growing",
		userId: player.userId,
	});

const told = () =>
	NotificationModel.countDocuments({
		recipientId: player.userId,
		type: "pets.eggReady",
	});

async function runOf(id: string): Promise<mongoose.Types.ObjectId> {
	const row = await PetIncubationModel.findById(id).orFail().lean();
	if (!row.runId) {
		throw new Error("no run");
	}
	return row.runId;
}

/** The contract of a started egg is finished, as its counters do it. */
const finish = (runId: mongoose.Types.ObjectId, at = NOW) =>
	withTransaction(async (session) => {
		const egg = await eggContractDone(runId, at, session);
		await endHatchContract(runId, session);
		return egg;
	});

const fulfilled = (tries: PromiseSettledResult<unknown>[]) =>
	tries.filter((one) => one.status === "fulfilled");

describe("a started egg", () => {
	test("is out of the inventory, and its time is on our clock", async () => {
		const id = await give();
		const { egg } = await startEgg(player, id, NOW);
		expect(egg).toMatchObject({
			contract: null,
			egg: "incubatorRare",
			ready: false,
			readyAt: READY.toISOString(),
			startedAt: NOW.toISOString(),
		});
		expect(await rows()).toEqual([]);
		const view = await myIncubator(player.userId, NOW);
		expect(petIncubatorResponseSchema.safeParse(view).error).toBeUndefined();
		expect(view).toMatchObject({ contract: null, incubator: egg, waiting: [] });
	});

	test("can't be traded, sold, hatched as another egg or started again", async () => {
		const id = await give();
		await startEgg(player, id, NOW);
		const friend = await makePlayer("friend");
		await expect(sendTrade(player, friend, [id])).rejects.toThrow();
		await expect(createListing(actor(player), id, 500)).rejects.toThrow();
		await expect(hatchEgg(player, id)).rejects.toMatchObject({
			code: "ITEM_NOT_FOUND",
		});
		await expect(startEgg(player, id, NOW)).rejects.toMatchObject({
			code: "ITEM_NOT_FOUND",
		});
		expect(await growing()).toBe(1);
	});

	test("has to be a special egg of the player that is not wrapped", async () => {
		const plain = await makeStoreItem({ type: PET_EGG_ITEM_TYPE });
		const { id } = await giveCopy(player, plain._id);
		await expect(startEgg(player, id, NOW)).rejects.toMatchObject({
			code: "NOT_A_SPECIAL_EGG",
		});
		const egg = await give();
		const thief = await makePlayer("thief");
		await expect(startEgg(thief, egg, NOW)).rejects.toMatchObject({
			code: "ITEM_NOT_FOUND",
		});
		await InventoryItemModel.updateOne(
			{ _id: egg },
			{ $set: { wrap: { at: NOW, by: thief.userId } } }
		);
		await expect(startEgg(player, egg, NOW)).rejects.toMatchObject({
			code: "ITEM_WRAPPED",
		});
		expect(await growing()).toBe(0);
		expect(await rows()).toHaveLength(2);
	});

	test("one that is not started does not hatch, and stays", async () => {
		const id = await give("incubatorEpic");
		await expect(hatchEgg(player, id)).rejects.toMatchObject({
			code: "EGG_NOT_STARTED",
		});
		expect((await rows()).map((row) => String(row._id))).toEqual([id]);
		expect((await myIncubator(player.userId, NOW)).waiting).toMatchObject([
			{ count: 1, egg: "incubatorEpic", id },
		]);
	});
});

describe("one place for each kind", () => {
	test("an incubator egg and a contract egg go side by side, a second one waits", async () => {
		const incubator = await start("incubatorRare");
		const contract = await start("contractRobot");
		const view = await myIncubator(player.userId, NOW);
		expect(view.incubator?.id).toBe(incubator.id);
		expect(view.contract?.id).toBe(contract.id);
		for (const key of ["incubatorEpic", "contractPocket"] as const) {
			// biome-ignore lint/performance/noAwaitInLoops: one egg after the other
			await expect(start(key)).rejects.toMatchObject({
				code: "INCUBATOR_BUSY",
			});
		}
		// Also when the first is ready: it keeps its place until it hatches.
		await expect(start("incubatorEpic", READY)).rejects.toMatchObject({
			code: "INCUBATOR_BUSY",
		});
		expect(await growing()).toBe(2);
		expect(await rows()).toHaveLength(3);
		// The refused contract left no run behind.
		expect(
			await ContractRunModel.countDocuments({ userId: player.userId })
		).toBe(1);
	});

	test("the same egg started four times at once is started once", async () => {
		const id = await give();
		const tries = await Promise.allSettled(
			Array.from({ length: 4 }, () => startEgg(player, id, NOW))
		);
		expect(fulfilled(tries)).toHaveLength(1);
		expect(await growing()).toBe(1);
		expect(await rows()).toEqual([]);
	});

	test("two eggs started at once: one starts, the other stays", async () => {
		const ids = [await give("incubatorRare"), await give("incubatorEpic")];
		const tries = await Promise.allSettled(
			ids.map((id) => startEgg(player, id, NOW))
		);
		expect(fulfilled(tries)).toHaveLength(1);
		for (const one of tries.filter((t) => t.status === "rejected")) {
			expect(one.reason.code).toBe("INCUBATOR_BUSY");
		}
		expect(await growing()).toBe(1);
		expect(await rows()).toHaveLength(1);
	});
});

describe("hatching", () => {
	test("waits for the time, then gives a pet only these eggs have", async () => {
		const { id } = await start();
		const early = new Date(READY.getTime() - 1);
		await expect(hatchStartedEgg(player, id, early)).rejects.toMatchObject({
			code: "EGG_NOT_READY",
		});
		expect(await rows()).toEqual([]);

		const { pet } = await hatchStartedEgg(player, id, READY);
		expect((await rows()).map((row) => String(row._id))).toEqual([pet.id]);
		const { odds, species } = SPECIAL_EGG_POOLS.incubatorRare;
		expect(species.map((one) => one.id)).toContain(pet.species);
		expect(odds[pet.rarity]).toBeGreaterThan(0);
		// Its place is free.
		await start("incubatorLegendary", READY);
	});

	test("happens once, also when it is asked four times at once", async () => {
		const { id } = await start();
		const tries = await Promise.allSettled(
			Array.from({ length: 4 }, () => hatchStartedEgg(player, id, READY))
		);
		expect(fulfilled(tries)).toHaveLength(1);
		for (const one of tries.filter((t) => t.status === "rejected")) {
			expect(one.reason.code).toBe("EGG_HATCHED");
		}
		expect(await rows()).toHaveLength(1);
	});

	test("and taking back at once is one or the other", async () => {
		const { id } = await start();
		const tries = await Promise.allSettled([
			hatchStartedEgg(player, id, READY),
			takeEggBack(player, id, READY),
		]);
		expect(fulfilled(tries)).toHaveLength(1);
		expect(await rows()).toHaveLength(1);
		expect(await growing()).toBe(0);
	});

	test("is for its owner only", async () => {
		const { id } = await start();
		const thief = await makePlayer("thief");
		for (const act of [hatchStartedEgg, takeEggBack]) {
			// biome-ignore lint/performance/noAwaitInLoops: one try after the other
			await expect(act(thief, id, READY)).rejects.toMatchObject({
				code: "ITEM_NOT_FOUND",
			});
		}
		expect(await growing()).toBe(1);
	});
});

describe("taking an egg back", () => {
	test("gives the same copy, and its time starts from nothing", async () => {
		const id = await give();
		const serial = await serialOfRow(id);
		const { egg } = await startEgg(player, id, NOW);
		expect(await takeEggBack(player, egg.id, NOW)).toEqual({ eggId: id });
		expect(await serialOfRow(id)).toBe(serial);
		await expect(takeEggBack(player, egg.id, NOW)).rejects.toMatchObject({
			code: "EGG_TAKEN_BACK",
		});
		await expect(hatchStartedEgg(player, egg.id, READY)).rejects.toMatchObject({
			code: "EGG_TAKEN_BACK",
		});
		const again = await startEgg(player, id, READY);
		expect(again.egg.readyAt).toBe(incubatedAt(12, READY).toISOString());
	});

	test("asked four times at once gives one egg", async () => {
		const { id } = await start();
		const tries = await Promise.allSettled(
			Array.from({ length: 4 }, () => takeEggBack(player, id, NOW))
		);
		expect(fulfilled(tries)).toHaveLength(1);
		expect(await rows()).toHaveLength(1);
	});

	test("ends its contract, and the progress is gone", async () => {
		const id = await give("contractPocket");
		const { egg } = await startEgg(player, id, NOW);
		const runId = await runOf(egg.id);
		await ContractTaskModel.updateMany({ runId }, { $set: { progress: 3 } });
		const before = await myIncubator(player.userId, NOW);
		expect(before.contract?.contract?.tasks.map((t) => t.progress)).toEqual([
			3, 3,
		]);

		await takeEggBack(player, egg.id, NOW);
		expect(await ContractRunModel.countDocuments({ _id: runId })).toBe(0);
		expect(await ContractTaskModel.countDocuments({ runId })).toBe(0);
		const again = await startEgg(player, id, NOW);
		expect(again.egg.contract?.tasks.map((t) => t.progress)).toEqual([0, 0]);
	});
});

describe("a contract egg", () => {
	test("hatches when its contract is finished, however long that takes", async () => {
		const egg = await start("contractRobot");
		expect(egg).toMatchObject({ ready: false, readyAt: null });
		const late = new Date("2028-01-01T00:00:00Z");
		await expect(hatchStartedEgg(player, egg.id, late)).rejects.toMatchObject({
			code: "EGG_NOT_READY",
		});

		const runId = await runOf(egg.id);
		expect(await finish(runId)).toBe("contractRobot");
		expect(await finish(runId)).toBeNull();
		expect(await told()).toBe(1);
		const row = await PetIncubationModel.findById(egg.id).lean();
		expect(row?.runId).toBeUndefined();
		const { contract } = await myIncubator(player.userId, NOW);
		expect(contract).toMatchObject({ ready: true, readyAt: NOW.toISOString() });
		expect(contract?.contract?.tasks.every((t) => t.progress === t.goal)).toBe(
			true
		);

		const { pet } = await hatchStartedEgg(player, egg.id, NOW);
		expect(SPECIAL_EGG_POOLS.contractRobot.species.map((s) => s.id)).toContain(
			pet.species
		);
	});

	test("that is ready can still be taken back", async () => {
		const id = await give("contractPocket");
		const { egg } = await startEgg(player, id, NOW);
		await finish(await runOf(egg.id));
		expect(await takeEggBack(player, egg.id, NOW)).toEqual({ eggId: id });
	});
});

describe("the ready notice", () => {
	test("comes once, when the egg is ready", async () => {
		await start();
		const { signal } = new AbortController();
		const early = new Date(READY.getTime() - 1);
		expect(await tellReadyIncubators(signal, early)).toBe(0);
		expect(await tellReadyIncubators(signal, READY)).toBe(1);
		expect(await tellReadyIncubators(signal, READY)).toBe(0);
		expect(await told()).toBe(1);
		const notice = await NotificationModel.findOne({
			recipientId: player.userId,
		}).lean();
		expect(notice).toMatchObject({
			message: "Your Rare Incubator Egg is ready to hatch.",
			payload: { href: "/pets/incubator" },
		});
	});

	test("does not come for a contract that runs, or for an egg taken back", async () => {
		await start("contractRobot");
		await takeEggBack(player, (await start()).id, NOW);
		const { signal } = new AbortController();
		expect(await tellReadyIncubators(signal, READY)).toBe(0);
		expect(await told()).toBe(0);
	});
});
