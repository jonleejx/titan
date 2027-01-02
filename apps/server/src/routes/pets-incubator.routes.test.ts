// /api/pets/incubator through the real app (#5430): starting and hatching ask
// for the 18+ answer, looking and taking back do not, and a retry starts once.
//
// Run: bun test src/routes/pets-incubator.routes.test.ts
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { PET_EGG_ITEM_TYPE } from "@hype/contracts/pets";
import type { HatchPetResponse } from "@hype/contracts/pets/api";
import type {
	PetIncubatorResponse,
	StartEggResponse,
	TakeEggBackResponse,
} from "@hype/contracts/pets/incubator-api";
import { specialEggFunction } from "@hype/contracts/pets/special-eggs";

import { setAgeChecksForTests } from "../lib/age-checks";
import {
	clearTestDatabase,
	resetTestDatabase,
	SERVER_TEST_DB_URL,
} from "../testing/db";

process.env.DATABASE_URL = SERVER_TEST_DB_URL;
process.env.JOBS_ENABLED = "false";
process.env.GAME_REV_WATCHER = "false";

const { mongoose, PetIncubationModel, UserModel } = await import("@hype/db");
const { routeHarness } = await import("../testing/route-harness");
const { giveCopy, makeStoreItem } = await import(
	"../services/inventory/history-test-helpers"
);
const { app, get, makeUser, origin } = await routeHarness();

type User = Awaited<ReturnType<typeof makeUser>>;

const INCUBATOR = "/api/pets/incubator";

beforeAll(async () => {
	await resetTestDatabase();
}, 60_000);

afterAll(async () => {
	setAgeChecksForTests(false);
	await clearTestDatabase();
	await mongoose.disconnect();
}, 60_000);

/** A player with one Rare Incubator Egg. */
async function keeper(name: string) {
	const user = await makeUser(name);
	const item = await makeStoreItem({
		function: specialEggFunction("incubatorRare"),
		name: "Rare Incubator Egg",
		type: PET_EGG_ITEM_TYPE,
	});
	const { id } = await giveCopy(
		{
			name: user.name,
			steamId: user.steamId,
			userId: new mongoose.Types.ObjectId(user.id),
		},
		item._id
	);
	return { eggId: id, user };
}

async function post<T>(
	path: string,
	body: unknown,
	{ key = randomUUID(), user }: { key?: string; user?: User } = {}
) {
	const res = await app.request(path, {
		body: JSON.stringify(body),
		headers: {
			"content-type": "application/json",
			"idempotency-key": key,
			origin,
			...(user ? { cookie: user.cookie } : {}),
		},
		method: "POST",
	});
	const json = (await res.json()) as T & { error?: { code?: string } };
	return { body: json, code: json.error?.code, status: res.status };
}

const isReady = (id: string) =>
	PetIncubationModel.updateOne({ _id: id }, { $set: { readyAt: new Date() } });

describe("the incubator", () => {
	test("needs a sign-in", async () => {
		const { eggId } = await keeper("No Cookie");
		expect((await get(INCUBATOR)).status).toBe(401);
		expect((await post(INCUBATOR, { eggId })).status).toBe(401);
	});

	test("needs the 18+ answer to start and hatch, not to look or take back", async () => {
		const { eggId, user } = await keeper("Young Keeper");
		const { body } = await post<StartEggResponse>(
			INCUBATOR,
			{ eggId },
			{ user }
		);
		const egg = `${INCUBATOR}/${body.egg.id}`;
		await isReady(body.egg.id);

		setAgeChecksForTests(true);
		await UserModel.updateOne(
			{ _id: user.id },
			{ $set: { ageBracket: "16plus" } }
		);
		const hatch = await post(`${egg}/hatch`, {}, { user });
		const look = await get<PetIncubatorResponse>(INCUBATOR, user);
		const back = await post<TakeEggBackResponse>(
			`${egg}/take-back`,
			{},
			{ user }
		);
		const start = await post(INCUBATOR, { eggId }, { user });
		setAgeChecksForTests(false);

		expect(hatch.code).toBe("ADULT_CONFIRMATION_REQUIRED");
		expect(look.body.incubator?.id).toBe(body.egg.id);
		expect(back.body).toEqual({ eggId });
		expect(start.code).toBe("ADULT_CONFIRMATION_REQUIRED");
	});

	test("a retry with the same key starts once, and the egg hatches once", async () => {
		const { eggId, user } = await keeper("Retry Keeper");
		const once = { key: randomUUID(), user };
		const first = await post<StartEggResponse>(INCUBATOR, { eggId }, once);
		const again = await post<StartEggResponse>(INCUBATOR, { eggId }, once);
		expect(first.status).toBe(200);
		expect(again.body).toEqual(first.body);

		const { id } = first.body.egg;
		const hatch = `${INCUBATOR}/${id}/hatch`;
		expect((await post(hatch, {}, { user })).code).toBe("EGG_NOT_READY");
		await isReady(id);
		const hatched = await post<HatchPetResponse>(hatch, {}, { user });
		expect(hatched.status).toBe(200);
		expect(hatched.body.eggId).toBe(eggId);
		expect((await post(hatch, {}, { user })).code).toBe("EGG_HATCHED");
	});

	test("refuses ids that are none", async () => {
		const { user } = await keeper("Wrong Keeper");
		expect((await post(INCUBATOR, { eggId: "egg" }, { user })).status).toBe(
			400
		);
		expect((await post(`${INCUBATOR}/egg/hatch`, {}, { user })).status).toBe(
			400
		);
		const none = String(new mongoose.Types.ObjectId());
		expect(
			(await post(`${INCUBATOR}/${none}/take-back`, {}, { user })).status
		).toBe(404);
	});
});
