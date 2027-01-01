// One answer for the first screen of a profile: every part says what its own
// address says to the same viewer, above all for a private profile (#1459).
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { featuredStatsPath } from "@hype/contracts/featured-stats";
import type { ProfileParts } from "@hype/contracts/profile-parts";

import {
	clearTestDatabase,
	resetTestDatabase,
	SERVER_TEST_DB_URL,
} from "../../testing/db";
import type { TestUser } from "../../testing/route-harness";

process.env.DATABASE_URL = SERVER_TEST_DB_URL;
process.env.JOBS_ENABLED = "false";

const { FollowModel, mongoose, ProfileModel } = await import("@hype/db");
const { routeHarness } = await import("../../testing/route-harness");
const { get, makeUser } = await routeHarness();

let open: TestUser;
let hidden: TestUser;
let mod: TestUser;

beforeAll(async () => {
	await resetTestDatabase();
	open = await makeUser("open");
	hidden = await makeUser("hidden");
	mod = await makeUser("mod", "mod");
	await ProfileModel.updateOne(
		{ steamId: hidden.steamId },
		{ $set: { "settings.privateProfile": true } }
	);
	const follow = (from: TestUser, to: TestUser) => ({
		followeeId: new mongoose.Types.ObjectId(to.id),
		followerId: new mongoose.Types.ObjectId(from.id),
	});
	await FollowModel.create([
		follow(open, hidden),
		follow(hidden, open),
		follow(mod, hidden),
	]);
}, 60_000);

afterAll(async () => {
	await clearTestDatabase();
	await mongoose.disconnect();
}, 60_000);

/** The answers of the single addresses, as `viewer` gets them. */
async function singleReads(steamId: string, viewer?: TestUser) {
	const profile = `/api/social/profiles/${steamId}`;
	const read = async (path: string) => {
		const { body, status } = await get<unknown>(path, viewer);
		return status === 200 ? body : null;
	};
	const [page, activity, card, featured, follows, levels, seasons, sponsored] =
		await Promise.all([
			read(profile),
			read(`${profile}/activity`),
			read(`${profile}/card`),
			read(featuredStatsPath(steamId)),
			read(`/api/social/follows/${steamId}/counts`),
			read(`${profile}/levels`),
			read(`/api/progression/seasons/players/${steamId}`),
			read(`/api/servers/sponsored-by/${steamId}`),
		]);
	return {
		page,
		parts: { activity, card, featured, follows, levels, seasons, sponsored },
	};
}

async function together(steamId: string, viewer?: TestUser) {
	const { body, status } = await get<{ parts: ProfileParts }>(
		`/api/social/profiles/${steamId}?parts=1`,
		viewer
	);
	expect(status).toBe(200);
	const { parts, ...page } = body;
	const { trade, ...others } = parts;
	return { page, parts: others, trade };
}

describe("a profile with its parts", () => {
	const viewers: [string, () => TestUser | undefined][] = [
		["a signed-out visitor", () => undefined],
		["another player", () => open],
		["its owner", () => hidden],
		["a moderator", () => mod],
	];
	for (const [who, viewer] of viewers) {
		for (const [kind, player] of [
			["a public", () => open],
			["a private", () => hidden],
		] as const) {
			test(`${who} reads ${kind} profile as one by one`, async () => {
				const { steamId } = player();
				const single = await singleReads(steamId, viewer());
				const { page, parts, trade } = await together(steamId, viewer());
				expect<unknown>({ page, parts }).toEqual(single);
				expect(trade).toBeDefined();
			}, 20_000);
		}
	}

	test("a private profile keeps its year and its friends to itself", async () => {
		const { page, parts } = await together(hidden.steamId);
		expect(page).toMatchObject({ viewable: false });
		expect(parts.activity).toBeNull();
		expect(parts.follows?.friends).toBeNull();
		expect(parts.featured).toEqual({ picked: false, tiles: [] });
		const own = await together(hidden.steamId, hidden);
		expect(own.parts.activity).not.toBeNull();
		expect(own.parts.follows?.friends).toBe(1);
	});

	test("without `parts` the answer is the profile alone", async () => {
		const { body } = await get<object>(`/api/social/profiles/${open.steamId}`);
		expect(body).not.toHaveProperty("parts");
	});

	test("an unknown player is not found", async () => {
		const { status } = await get(
			"/api/social/profiles/76561198999999999?parts=1"
		);
		expect(status).toBe(404);
	});
});
