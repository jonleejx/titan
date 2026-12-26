// Pet Week from before its first minute to after its last on its real dates,
// with the server's clock moved (#2592): the first goal pays the egg, the
// server counts the hatch, the minutes and the meals by itself, a request sent
// again counts once, and the finished pack pays once.
import { afterEach, describe, expect, setSystemTime, test } from "bun:test";
import { PET_SLOT_ID } from "@hype/contracts/pets";
import { type PetFoodKey, petFoodFunction } from "@hype/contracts/pets/care";
import { petEggFunction } from "@hype/contracts/pets/eggs";
import { PET_TASK_RULES } from "@hype/contracts/pets/tasks";
import {
	ChallengeModel,
	GamePlayerStateModel,
	InventoryItemModel,
	LedgerEntryModel,
	StoreItemModel,
	UserChallengeModel,
} from "@hype/db";

import { startLiveSets } from "../../challenges/auto-start";
import { ensureModeModules, PLAY_ACTIVE } from "../../challenges/mode-modules";
import { PET_WEEK } from "../../challenges/pet-week-pack";
import { ensureSeasonPack } from "../../challenges/season-pack";
import {
	giveCopy,
	makePlayer,
	type Player,
} from "../../inventory/history-test-helpers";
import { equipItem } from "../../inventory/loadout";
import { ensurePetItems, FOUND_EGGS } from "../../inventory/pet-items";
import { feedPet } from "../../inventory/pets/care";
import { hatchEgg } from "../../inventory/pets/hatch";
import { givePet } from "../../inventory/pets/testing";
import { playerOf } from "../economy/pet.fixtures";
import { createSimServer } from "../testing/sim";
import {
	A,
	counters,
	join,
	setupSuite,
	suite,
} from "./challenges-contracts.fixtures";

setupSuite();
afterEach(() => {
	setSystemTime();
});

const OPEN = "2027-01-02T16:00:00Z";
/** Long enough before now to report the minutes below. */
const JOINED = 560;

/** The pack made on 30 December, before it opens. */
async function prepare() {
	setSystemTime(new Date("2026-12-30T12:00:00Z"));
	suite.sim = await createSimServer(suite.app);
	await ensureModeModules();
	await StoreItemModel.insertMany([
		{ legacyId: 2302, name: "XP", type: "Display" },
		{ legacyId: 2303, name: "Gems", type: "Display" },
	]);
	await ensurePetItems();
	await ensurePetItems(FOUND_EGGS);
	expect(await ensureSeasonPack(PET_WEEK)).toMatchObject({ created: true });
}

/** Moves the clock; A leaves before and has been on for a while after it. */
async function clockTo(time: string) {
	suite.sim.disconnect(A);
	await suite.sim.drain();
	setSystemTime(new Date(time));
	suite.sim.connect(A, undefined, suite.sim.now() - JOINED);
	await suite.sim.drain();
	// The job that hands out a pack that has opened runs every minute.
	await startLiveSets();
}

/** The player's row of the goal that `module` counts, if they have one. */
async function rowOf({ userId }: Player, module: string) {
	const name = PET_WEEK.challenges.find((c) => c.module === module)?.name;
	const goal = await ChallengeModel.findOne({ name }).lean();
	return await UserChallengeModel.findOne({
		challengeId: goal?._id,
		userId,
	}).lean();
}

const progressOf = async (player: Player, module: string) =>
	(await rowOf(player, module))?.progress ?? null;

/** Puts a goal where hours of play would have it. */
async function progressTo(player: Player, module: string, progress: number) {
	const row = await rowOf(player, module);
	await UserChallengeModel.updateOne({ _id: row?._id }, { $set: { progress } });
}

async function itemOf(functionText: string) {
	const item = await StoreItemModel.findOne({ function: functionText }).lean();
	if (!item) {
		throw new Error(`no item ${functionText}`);
	}
	return item._id;
}

const COMMON_EGG = petEggFunction("common");

async function held({ userId }: Player, functionText: string) {
	const itemId = await itemOf(functionText);
	return await InventoryItemModel.find({ itemId, userId }).lean();
}

const setFood = (petId: string, food: number) =>
	InventoryItemModel.updateOne({ _id: petId }, { $set: { "pet.food": food } });

/** Feed the pet on the website, with a food the player is given for it. */
async function feed(player: Player, petId: string, food: PetFoodKey) {
	await giveCopy(player, await itemOf(petFoodFunction(food)));
	return await feedPet(player, petId, food, { via: "applied" });
}

/** A meal for a pet that is hungry again. */
async function meal(player: Player, petId: string) {
	await setFood(petId, 10);
	await feed(player, petId, "bread");
}

/** Queues a report of `seconds` of play that ended `ago` seconds before now. */
function played(seconds: number, ago: number) {
	const to = suite.sim.now() - ago;
	suite.sim.counter(A, "playtime:red", seconds);
	suite.sim.flushCounters(A, { from: to - seconds, to });
}

/** The Gems the finished pack paid, one number for each time. */
async function gemsPaid({ userId }: Player) {
	const rows = await LedgerEntryModel.find({
		currency: "gems",
		reason: {
			$in: ["game:challenges.setCompleted", "site:challenges.setCompleted"],
		},
		userId,
	}).lean();
	return rows.map(({ delta }) => delta);
}

test("the job puts the pack in place", async () => {
	// Imported here: the app's env has to be set first.
	const { CODE_PACKS } = await import("../../../jobs/pkg-challenges");
	expect(CODE_PACKS.map(({ key }) => key)).toContain(PET_WEEK.key);
});

describe("Pet Week", () => {
	test("the whole week: the egg, the hatch, the minutes, the meals, one bonus", async () => {
		await prepare();
		await join(A);
		const player = await playerOf(A);

		// Before it opens nothing counts, not even a hatch.
		const early = await giveCopy(player, await itemOf(COMMON_EGG));
		await hatchEgg(player, early.id);
		expect(await rowOf(player, "pet_hatch")).toBeNull();

		await clockTo(OPEN);
		expect(await progressOf(player, "pet_hatch")).toBe(0);

		// The last of the two hours pays the egg, once.
		expect(await held(player, COMMON_EGG)).toHaveLength(0);
		await progressTo(player, PLAY_ACTIVE, 119);
		const play = await rowOf(player, PLAY_ACTIVE);
		counters(A, { [`challenge:${String(play?._id)}`]: 1 });
		await suite.sim.flush({ duplicate: true });
		const eggs = await held(player, COMMON_EGG);
		expect(eggs).toHaveLength(1);

		// Asked twice at once: one hatch and one point.
		const eggId = String(eggs[0]?._id);
		const tries = await Promise.allSettled([
			hatchEgg(player, eggId),
			hatchEgg(player, eggId),
		]);
		const hatched = tries.flatMap((t) =>
			t.status === "fulfilled" ? [t.value.pet.id] : []
		);
		expect(hatched).toHaveLength(1);
		const [petId = ""] = hatched;
		expect(await rowOf(player, "pet_hatch")).toMatchObject({
			progress: 1,
			status: "completed",
		});

		// Eight minutes with the pet are eight points, also when sent again.
		await equipItem(player, petId, 0, PET_SLOT_ID);
		await clockTo("2027-01-04T10:00:00Z");
		played(480, 60);
		await suite.sim.flush({ duplicate: true });
		expect(await progressOf(player, "pet_play")).toBe(8);
		await progressTo(player, "pet_play", 119);
		played(60, 0);
		await suite.sim.flush();
		expect((await rowOf(player, "pet_play"))?.status).toBe("completed");

		await meal(player, petId);
		await meal(player, petId);
		expect(await progressOf(player, "pet_feed")).toBe(2);
		expect(await gemsPaid(player)).toEqual([]);

		// The third meal finishes the pack; a fourth pays nothing more.
		await meal(player, petId);
		expect((await rowOf(player, "pet_feed"))?.status).toBe("completed");
		await meal(player, petId);
		expect(await gemsPaid(player)).toEqual([500]);
		const treats = await held(player, petFoodFunction("robo_sandvich"));
		expect(treats).toHaveLength(2);
	}, 60_000);

	test("counts for a player who is only on the website", async () => {
		await prepare();
		const player = await makePlayer("visitor");
		const pet = await givePet(player);
		setSystemTime(new Date("2027-01-05T09:00:00Z"));
		await meal(player, pet.id);
		expect(await progressOf(player, "pet_feed")).toBe(1);
		// A meal the pet refuses is no meal.
		await setFood(pet.id, 100);
		await expect(feed(player, pet.id, "bread")).rejects.toMatchObject({
			code: "PET_FULL",
		});
		expect(await progressOf(player, "pet_feed")).toBe(1);
	});

	test("a day adds no more than its limit, and the next day counts again", async () => {
		await prepare();
		const player = await makePlayer("cook");
		const pet = await givePet(player);
		setSystemTime(new Date("2027-01-05T09:00:00Z"));
		await meal(player, pet.id);
		const { dailyMax } = PET_TASK_RULES.pet_feed;
		await GamePlayerStateModel.updateOne(
			{ steamId: player.steamId },
			{ $set: { "daily.totals.pet:task:pet_feed": dailyMax } }
		);
		await meal(player, pet.id);
		expect(await progressOf(player, "pet_feed")).toBe(1);
		setSystemTime(new Date("2027-01-06T09:00:00Z"));
		await meal(player, pet.id);
		expect(await progressOf(player, "pet_feed")).toBe(2);
	});

	test("nothing counts once it has ended", async () => {
		await prepare();
		const player = await makePlayer("late");
		const pet = await givePet(player);
		setSystemTime(new Date("2027-01-09T15:59:00Z"));
		await meal(player, pet.id);
		setSystemTime(new Date("2027-01-09T16:00:00Z"));
		await meal(player, pet.id);
		expect(await progressOf(player, "pet_feed")).toBe(1);
	});
});
