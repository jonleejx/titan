// What the contracts hub shows to everybody is kept in memory (#3182): a page
// reads neither the texts of the law modules nor the open group contracts.
// Run: cd apps/server && bun test src/services/progression/hub/keep-hub.test.ts
import {
	afterAll,
	beforeAll,
	beforeEach,
	expect,
	setDefaultTimeout,
	setSystemTime,
	test,
} from "bun:test";
import { LawModuleModel, mongoose } from "@hype/db";

import {
	clearTestDatabase,
	resetTestDatabase,
	SERVER_TEST_DB_URL,
} from "../../../testing/db";
import { allStepsDuring } from "../../game/testing/steps";
import { openGroups } from "./hub-groups";
import { moduleDescriptions } from "./hub-parts";
import { keepHub } from "./keep-hub";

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

test("a page reads no kept text or group contract again", async () => {
	await LawModuleModel.create({ code: "kill", description: "Kills" });
	setSystemTime(START);
	await keepHub(START);

	const kept = await allStepsDuring(async () => {
		expect(await moduleDescriptions(["kill", "kill", ""])).toEqual(
			new Map([["kill", "Kills"]])
		);
		expect(await openGroups(START)).toEqual([]);
	});
	expect(kept).toEqual([]);

	// A module that came after the refresh is read, so its text shows at once.
	await LawModuleModel.create({ code: "heal", description: "Healing" });
	expect(await moduleDescriptions(["kill", "heal"])).toEqual(
		new Map([
			["kill", "Kills"],
			["heal", "Healing"],
		])
	);

	// Each day has other group contracts: the kept ones are not for tomorrow.
	const tomorrow = await allStepsDuring(() =>
		openGroups(new Date(START.getTime() + DAY))
	);
	expect(tomorrow.length).toBeGreaterThan(0);
});
