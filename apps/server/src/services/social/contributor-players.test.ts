// GET /api/social/contributors: a Titan profile stands beside a GitHub name
// only where the player shows that link in public (#6998).
//   cd apps/server && bun test src/services/social/contributor-players.test.ts
import { afterAll, beforeAll, expect, test } from "bun:test";
import { CONTRIBUTORS } from "@hype/contracts/contributors";
import type { ContributorPlayers } from "@hype/contracts/social";
import { AccountModel, mongoose, ProfileModel, UserModel } from "@hype/db";
import { Hono } from "hono";

import type { AppEnv } from "../../lib/http";
import { contributorPlayerRoutes } from "../../routes/social/players";
import {
	clearTestDatabase,
	resetTestDatabase,
	SERVER_TEST_DB_URL,
} from "../../testing/db";
import { readContributorPlayers } from "./contributor-players";

const steamId = (n: number) => String(76_561_198_770_000_000n + BigInt(n));

async function player(
	n: number,
	github: Record<string, unknown>,
	profile: Record<string, unknown> = {}
) {
	const userId = new mongoose.Types.ObjectId();
	const now = new Date();
	await UserModel.collection.insertOne({
		_id: userId,
		email: `contributor${n}@example.com`,
		name: `C${n}`,
		role: "user",
		steamId: steamId(n),
	});
	await ProfileModel.collection.insertOne({
		name: `C${n}`,
		score: 0,
		steamId: steamId(n),
		userId,
		...profile,
	});
	await AccountModel.collection.insertOne({
		createdAt: now,
		providerId: "github",
		updatedAt: now,
		userId,
		...github,
	});
}

const listed = String(CONTRIBUTORS[0]?.id);

beforeAll(async () => {
	if (mongoose.connection.readyState !== 1) {
		await mongoose.connect(SERVER_TEST_DB_URL);
	}
	await resetTestDatabase();
	await player(1, { accountId: listed, username: "shown" });
	await player(2, {
		accountId: "2",
		showOnProfile: false,
		username: "hidden",
	});
	await player(
		3,
		{ accountId: "3", username: "private" },
		{ settings: { privateProfile: true } }
	);
	await player(4, { accountId: "4", username: "not-asked" });
}, 60_000);

afterAll(async () => {
	await clearTestDatabase();
	await mongoose.disconnect();
});

test("a hidden link and a private profile are left out", async () => {
	const { players } = await readContributorPlayers([listed, "2", "3", "9"]);
	expect(Object.keys(players)).toEqual([listed]);
	expect(players[listed]).toMatchObject({ name: "C1", steamId: steamId(1) });
	for (const field of ["id", "role", "userId", "legacyId"]) {
		expect(players[listed]).not.toHaveProperty(field);
	}
});

test("the route answers the people of the list, cached for everybody", async () => {
	const app = new Hono<AppEnv>().route("/", contributorPlayerRoutes);
	const res = await app.request("/");
	expect(res.status).toBe(200);
	expect(res.headers.get("cache-control")).toContain("public");
	const { players } = (await res.json()) as ContributorPlayers;
	expect(Object.keys(players)).toEqual([listed]);
});
