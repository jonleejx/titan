// The campaigns are kept in memory for every visitor (#3182): a page asks the
// database only for the player's own rows, and a change shows after a refresh.
// Run: cd apps/server && bun test src/services/challenges/keep-packs.test.ts
import {
	afterAll,
	beforeAll,
	beforeEach,
	expect,
	setDefaultTimeout,
	setSystemTime,
	test,
} from "bun:test";
import {
	ChallengeCategoryModel,
	ChallengeModel,
	ChallengeRequirementModel,
	ChallengeRewardModel,
	ChallengeSetModel,
	LawModuleModel,
	mongoose,
	StoreItemModel,
	UserChallengeModel,
} from "@hype/db";

import { KEEP_MS } from "../../lib/kept-rows";
import {
	clearTestDatabase,
	resetTestDatabase,
	SERVER_TEST_DB_URL,
} from "../../testing/db";
import { allStepsDuring } from "../game/testing/steps";
import { readPacks } from "./hub";
import { keepPacks } from "./keep-packs";

setDefaultTimeout(60_000);

const DAY = 86_400_000;
// In the past, so what this file keeps is too old for every other test.
const START = new Date(Date.now() - DAY);

beforeAll(async () => {
	if (mongoose.connection.readyState !== 1) {
		await mongoose.connect(SERVER_TEST_DB_URL);
	}
	await resetTestDatabase();
}, 60_000);

beforeEach(clearTestDatabase);

afterAll(async () => {
	setSystemTime();
	await clearTestDatabase();
	await mongoose.disconnect();
});

const packNames = async (userId: mongoose.Types.ObjectId) =>
	(await readPacks(userId, START)).categories.flatMap((group) =>
		group.sets.map((set) => set.name)
	);

async function seedPack(name: string, categoryId: mongoose.Types.ObjectId) {
	const set = await ChallengeSetModel.create({
		categoryId,
		description: "",
		enabled: true,
		expiresAt: new Date(START.getTime() + 30 * DAY),
		name,
		rewardRequirement: 0,
		unlockAt: new Date(START.getTime() - DAY),
	});
	const module = await LawModuleModel.create({ code: `kill-${name}` });
	const step = await ChallengeModel.create({
		description: "",
		lawModuleId: module._id,
		map: "ctf_2fort",
		name: `${name} step`,
		points: 5,
		setId: set._id,
		unlockAt: new Date(START.getTime() - DAY),
	});
	const item = await StoreItemModel.create({
		name: `${name} item`,
		quality: "unique",
		type: "misc",
	});
	await ChallengeRewardModel.create({
		challengeId: step._id,
		itemId: item._id,
		quantity: 1,
	});
	return { set, step };
}

test("kept campaigns cost a page only the player's own rows", async () => {
	const player = new mongoose.Types.ObjectId();
	const group = await ChallengeCategoryModel.create({
		enabled: true,
		name: "Tour",
	});
	const first = await seedPack("Alpha", group._id);
	const second = await seedPack("Beta", group._id);
	await ChallengeRequirementModel.create({
		requiredSetId: first.set._id,
		setId: second.set._id,
	});
	await UserChallengeModel.create({
		challengeId: first.step._id,
		progress: 3,
		setId: first.set._id,
		status: "active",
		steamId: "76561198000000001",
		userId: player,
	});

	setSystemTime(START);
	const fresh = await readPacks(player, START);
	// A row of a pack that is gone changes nothing.
	await UserChallengeModel.create({
		challengeId: new mongoose.Types.ObjectId(),
		progress: 9,
		setId: new mongoose.Types.ObjectId(),
		status: "completed",
		steamId: "76561198000000001",
		userId: player,
	});
	expect(await readPacks(player, START)).toEqual(fresh);
	await keepPacks(START);
	const steps = await allStepsDuring(async () => {
		expect(await readPacks(player, START)).toEqual(fresh);
	});
	expect(steps).toEqual([`${UserChallengeModel.collection.name}.find`]);
	// The kept rows are shared: a read leaves them as they are.
	expect(await readPacks(player, START)).toEqual(fresh);

	// A new pack shows at the next refresh, with its steps and rewards.
	await seedPack("Gamma", group._id);
	expect(await packNames(player)).toEqual(["Alpha", "Beta"]);
	await keepPacks(START);
	expect(await packNames(player)).toEqual(["Alpha", "Beta", "Gamma"]);

	// One that is switched off goes the same way, and when nobody refreshes any
	// more the page reads for itself.
	await ChallengeSetModel.updateOne(
		{ _id: second.set._id },
		{ $set: { enabled: false } }
	);
	expect(await packNames(player)).toEqual(["Alpha", "Beta", "Gamma"]);
	setSystemTime(new Date(START.getTime() + KEEP_MS + 1));
	expect(await packNames(player)).toEqual(["Alpha", "Gamma"]);
});
