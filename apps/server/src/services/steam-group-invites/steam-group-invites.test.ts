// Steam group invites for new players (#164), from the first join through the
// real game API to what the Steam bot is given.
import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";
import {
	BanModel,
	mongoose,
	ProfileModel,
	SteamGroupInviteModel,
} from "@hype/db";

import type { App } from "../../app";
import { forgetBanLockouts } from "../../lib/ban-gate";
import { STEAM_GROUP_GID } from "../commerce/constants";
import { setSteamGroupReader } from "../commerce/steam-group";
import { clearFlagsCache, setFlag } from "../core/flags";
import { clearGameDb, setupGameTests } from "../game/testing/setup";
import { createSimServer } from "../game/testing/sim";
import { clearCache } from "../stats/cache";
import {
	claimGroupInvites,
	finishGroupInvite,
	INVITE_BATCH,
	INVITE_DAILY_LIMIT,
	INVITE_LATE_MS,
	INVITE_RETRY_MS,
	STEAM_GROUP_ID64,
} from "./claim";
import { INVITE_DELAY_MS } from "./queue";

const A = "76561198000004321";
const B = "76561198000000001";
const MINUTE_MS = 60_000;

let app: App;
let groupsOf: (steamId: string) => Promise<unknown>;

const inGroups = (...gids: string[]) => ({
	response: { groups: gids.map((gid) => ({ gid })), success: true },
});

beforeAll(async () => {
	app = await setupGameTests(["SteamGroupInvite", "WelcomeBoost"]);
}, 120_000);

beforeEach(async () => {
	await clearGameDb();
	clearFlagsCache();
	clearCache("steam-group:");
	forgetBanLockouts();
	groupsOf = () => Promise.resolve(inGroups("1"));
	setSteamGroupReader((steamId) => groupsOf(steamId));
});

afterAll(() => {
	clearCache("steam-group:");
	clearFlagsCache();
	setSteamGroupReader(null);
});

const turn = (on: boolean) =>
	setFlag("steamGroupInvites", on, new mongoose.Types.ObjectId());

async function join(steamId: string) {
	const server = await createSimServer(app);
	server.connect(steamId);
	await server.flush();
	server.disconnect(steamId);
	await server.flush();
}

const rowOf = (steamId: string) =>
	SteamGroupInviteModel.findOne({ steamId }).lean();

const inMs = (ms: number) => new Date(Date.now() + ms);
/** Just after the invite of a join now is due. */
const nextDay = () => inMs(INVITE_DELAY_MS + MINUTE_MS);
const given = async (now: Date) =>
	(await claimGroupInvites(now)).map((invite) => invite.steamId);

test("the group's 64-bit id is the one of its short id", () => {
	expect(BigInt(STEAM_GROUP_ID64) - BigInt(STEAM_GROUP_GID)).toBe(
		BigInt("103582791429521408")
	);
});

test("off: a first join queues nothing, and nothing queued goes out", async () => {
	await join(A);
	expect(await rowOf(A)).toBeNull();
	await turn(true);
	await join(B);
	await turn(false);
	expect(await given(nextDay())).toEqual([]);
	expect((await rowOf(B))?.state).toBe("pending");
});

test("a new player gets one a day after the first join, once", async () => {
	await turn(true);
	await join(A);
	expect(await given(inMs(INVITE_DELAY_MS - MINUTE_MS))).toEqual([]);
	// Two fetches at the same moment: one of them gets it.
	const both = await Promise.all([given(nextDay()), given(nextDay())]);
	expect(both.flat()).toEqual([A]);
	expect(await given(inMs(3 * INVITE_DELAY_MS))).toEqual([]);

	const id = String((await rowOf(A))?._id);
	expect(await finishGroupInvite(id, true)).toBe(true);
	expect(await finishGroupInvite(id, false)).toBe(false);
	expect((await rowOf(A))?.state).toBe("sent");
	await join(A);
	expect(await SteamGroupInviteModel.countDocuments()).toBe(1);
});

test("a player from before gets none", async () => {
	await turn(true);
	await ProfileModel.create({
		lastPlayedAt: inMs(-800 * INVITE_DELAY_MS),
		legacyId: 11,
		name: "Back",
		steamId: A,
		userId: new mongoose.Types.ObjectId(),
	});
	await join(A);
	expect(await rowOf(A)).toBeNull();
});

test("switched off, banned, gone or already in the group: never asked", async () => {
	await turn(true);
	const cases: Record<string, () => Promise<unknown>> = {
		"76561198000000011": () =>
			ProfileModel.updateOne(
				{ steamId: "76561198000000011" },
				{ $set: { "settings.steamGroupInvites": false } }
			),
		"76561198000000012": () =>
			BanModel.create({
				lengthSeconds: 0,
				permanent: true,
				reason: "Cheating",
				steamId: "76561198000000012",
			}),
		"76561198000000013": () =>
			ProfileModel.deleteOne({ steamId: "76561198000000013" }),
		"76561198000000014": () => {
			groupsOf = (steamId) =>
				Promise.resolve(
					inGroups(steamId === "76561198000000014" ? STEAM_GROUP_GID : "1")
				);
			return Promise.resolve();
		},
	};
	for (const [steamId, change] of Object.entries(cases)) {
		// biome-ignore lint/performance/noAwaitInLoops: one join after another
		await join(steamId);
		await change();
	}
	expect(await given(nextDay())).toEqual([]);
	expect(await SteamGroupInviteModel.countDocuments({ state: "skipped" })).toBe(
		4
	);
});

test("Steam gives no answer: asked again later; hidden groups: invited", async () => {
	await turn(true);
	await join(A);
	groupsOf = () => Promise.reject(new Error("down"));
	const now = nextDay();
	expect(await given(now)).toEqual([]);
	clearCache("steam-group:");
	groupsOf = () => Promise.resolve({ response: { success: false } });
	const again = now.getTime() + INVITE_RETRY_MS;
	expect(await given(new Date(again - 1))).toEqual([]);
	expect(await given(new Date(again))).toEqual([A]);
});

test("two weeks after the first join it is too late", async () => {
	await turn(true);
	await join(A);
	expect(await given(inMs(INVITE_LATE_MS + MINUTE_MS))).toEqual([]);
	expect((await rowOf(A))?.state).toBe("skipped");
});

test("a few per fetch, and a limit per day", async () => {
	await turn(true);
	const now = nextDay();
	const joinedAt = new Date(now.getTime() - INVITE_DELAY_MS);
	const people = Array.from({ length: INVITE_BATCH + 3 }, (_, i) => ({
		name: `P${i}`,
		steamId: `7656119800001${String(i).padStart(4, "0")}`,
		userId: new mongoose.Types.ObjectId(),
	}));
	await ProfileModel.insertMany(people);
	await SteamGroupInviteModel.insertMany(
		people.map(({ steamId, userId }) => ({
			dueAt: joinedAt,
			joinedAt,
			steamId,
			userId,
		}))
	);
	expect(await given(now)).toHaveLength(INVITE_BATCH);
	await SteamGroupInviteModel.insertMany(
		Array.from({ length: INVITE_DAILY_LIMIT - INVITE_BATCH - 1 }, (_, i) => ({
			claimedAt: now,
			dueAt: joinedAt,
			joinedAt,
			state: "sent",
			steamId: `7656119800002${String(i).padStart(4, "0")}`,
			userId: new mongoose.Types.ObjectId(),
		}))
	);
	expect(await given(now)).toHaveLength(1);
	expect(await given(now)).toEqual([]);
	// A day later there is room again.
	expect(
		await given(new Date(now.getTime() + INVITE_DELAY_MS + 1))
	).toHaveLength(2);
});
