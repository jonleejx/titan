/// <reference types="bun" />
// HTTP checks of /api/rewarded-ads (#678): hidden while the switch is off or a
// setting is missing, sign-in, and that only a signed message pays. The rules
// of paying are in services/rewarded-ads/settle.test.ts.
import {
	afterAll,
	beforeAll,
	describe,
	expect,
	setDefaultTimeout,
	test,
} from "bun:test";
import type {
	RewardedAdStart,
	RewardedAdsState,
	RewardedAdViewStatus,
} from "@hype/contracts/rewarded-ads";
import { mongoose } from "@hype/db";
import { Hono } from "hono";

import type { AppEnv } from "../lib/http";
import type { RewardedAdsSettings } from "../services/rewarded-ads/settings";
import {
	clearTestDatabase,
	resetTestDatabase,
	SERVER_TEST_DB_URL,
} from "../testing/db";

process.env.DATABASE_URL = SERVER_TEST_DB_URL;
process.env.JOBS_ENABLED = "false";
const { onError } = await import("../lib/http");
const { createRewardedAdsRoutes } = await import("./rewarded-ads");
const { setFlag } = await import("../services/core/flags");
const {
	adPay,
	makeViewer,
	newTransaction,
	playOnServer,
	signedQuery,
	TEST_SETTINGS,
} = await import("../services/rewarded-ads/testing");

setDefaultTimeout(60_000);

/** What the routes read on each request; null is a missing setting. */
let settings: RewardedAdsSettings | null = TEST_SETTINGS;

const app = new Hono<AppEnv>();
app.use(async (c, next) => {
	const id = c.req.header("x-test-user");
	const ageBracket = c.req.header("x-test-age");
	c.set(
		"user",
		id
			? ({ ageBracket, id, role: "user" } as unknown as NonNullable<
					AppEnv["Variables"]["user"]
				>)
			: null
	);
	await next();
});
app.route(
	"/api/rewarded-ads",
	createRewardedAdsRoutes(() => settings)
);
app.onError(onError);

const setAds = (on: boolean) =>
	setFlag("rewardedAds", on, new mongoose.Types.ObjectId());

const send = (
	method: "GET" | "POST",
	path: string,
	headers: Record<string, string> = {}
) =>
	Promise.resolve(app.request(`/api/rewarded-ads${path}`, { headers, method }));
const as = (userId: string) => ({ "x-test-user": userId });
const codeOf = async (res: Response) =>
	((await res.json()) as { error: { code: string } }).error.code;

/** The ad company's request for `viewId`. */
function confirm(userId: string, viewId: string, signature?: string) {
	const signed = signedQuery({
		transactionId: newTransaction(),
		userId,
		viewId,
	});
	return send("GET", `/callback?${signed.query}`, {
		"x-ayetstudios-security-hash": signature ?? signed.signature,
	});
}

async function start(userId: string) {
	const res = await send("POST", "/views", as(userId));
	expect(res.status).toBe(200);
	return (await res.json()) as RewardedAdStart;
}

const SOME_ID = "0123456789abcdef01234567";

beforeAll(async () => {
	if (mongoose.connection.readyState !== 1) {
		await mongoose.connect(SERVER_TEST_DB_URL);
	}
	await resetTestDatabase();
	await setAds(true);
});
afterAll(async () => {
	await clearTestDatabase();
	await mongoose.disconnect();
});

describe("rewarded ads that are off", () => {
	const everyRoute = async (userId: string, viewId: string) => {
		const answers = await Promise.all([
			send("GET", "", as(userId)),
			send("POST", "/views", as(userId)),
			send("GET", `/views/${viewId}`, as(userId)),
			confirm(userId, viewId),
		]);
		return answers.map((res) => res.status);
	};

	test("answer 404 everywhere with the switch off or a setting missing, and pay nothing", async () => {
		const player = await makeViewer();
		const { id } = await start(player.userId);
		await setAds(false);
		expect(await everyRoute(player.userId, id)).toEqual([404, 404, 404, 404]);
		await setAds(true);
		settings = null;
		expect(await codeOf(await send("GET", ""))).toBe("FEATURE_OFF");
		expect(await everyRoute(player.userId, id)).toEqual([404, 404, 404, 404]);
		settings = TEST_SETTINGS;
		expect(await adPay(player.oid)).toEqual({ entries: 0, gems: 0, paid: 0 });
		// Back on, the ad that waited pays.
		expect((await confirm(player.userId, id)).status).toBe(200);
		expect((await adPay(player.oid)).gems).toBe(10);
	});
});

describe("the player's routes", () => {
	test("need a session", async () => {
		const answers = await Promise.all([
			send("GET", ""),
			send("POST", "/views"),
			send("GET", `/views/${SOME_ID}`),
		]);
		expect(answers.map((res) => res.status)).toEqual([401, 401, 401]);
	});

	test("start an ad and say when it has paid", async () => {
		const player = await makeViewer();
		const { id } = await start(player.userId);
		const view = async () => {
			const res = await send("GET", `/views/${id}`, as(player.userId));
			return ((await res.json()) as RewardedAdViewStatus).status;
		};
		expect(await view()).toBe("open");
		const paid = await confirm(player.userId, id);
		expect(await paid.json()).toEqual({ result: "paid" });
		expect(await view()).toBe("paid");
		const res = await send("GET", "", as(player.userId));
		expect(((await res.json()) as RewardedAdsState).paidToday).toBe(1);
	});

	test("refuse a player on a server, one under 18 and an ad of somebody else", async () => {
		const [player, other] = [await makeViewer(), await makeViewer()];
		const { id } = await start(other.userId);
		const foreign = await send("GET", `/views/${id}`, as(player.userId));
		expect(foreign.status).toBe(404);
		const minor = await send("POST", "/views", {
			...as(player.userId),
			"x-test-age": "under18",
		});
		expect([minor.status, await codeOf(minor)]).toEqual([403, "AD_UNDER_18"]);
		await playOnServer(player.steamId, new Date());
		const playing = await send("POST", "/views", as(player.userId));
		expect([playing.status, await codeOf(playing)]).toEqual([
			409,
			"AD_ON_SERVER",
		]);
	});
});

describe("the ad company's message", () => {
	test("without the right signature is refused and pays nothing", async () => {
		const player = await makeViewer();
		const { id } = await start(player.userId);
		const wrongKey = signedQuery(
			{ transactionId: "t", userId: player.userId, viewId: id },
			"somebody-elses-key-0123456789abcdef"
		).signature;
		for (const signature of ["", "nonsense", "0".repeat(64), wrongKey]) {
			// biome-ignore lint/performance/noAwaitInLoops: one try after another
			const res = await confirm(player.userId, id, signature);
			expect(res.status).toBe(401);
		}
		// The player's own session is no signature.
		const own = await send("GET", `/callback?view=${id}`, as(player.userId));
		expect(own.status).toBe(401);
		expect(await adPay(player.oid)).toEqual({ entries: 0, gems: 0, paid: 0 });
	});

	test("that is signed but names no ad is an error, so it comes again and pays then", async () => {
		const player = await makeViewer();
		const { id } = await start(player.userId);
		// What their server sends while `{custom_1}` is not in the address.
		for (const viewId of ["", "{custom_1}"]) {
			// biome-ignore lint/performance/noAwaitInLoops: one try after another
			const res = await confirm(player.userId, viewId);
			expect([res.status, await codeOf(res)]).toEqual([400, "BAD_REQUEST"]);
		}
		expect(await adPay(player.oid)).toEqual({ entries: 0, gems: 0, paid: 0 });
		const paid = await confirm(player.userId, id);
		expect(await paid.json()).toEqual({ result: "paid" });
	});

	test("for an ad that nobody started is answered, so it does not come again", async () => {
		const player = await makeViewer();
		const res = await confirm(player.userId, SOME_ID);
		expect(res.status).toBe(200);
		expect(await res.json()).toEqual({ result: "refused" });
	});

	test("sent again pays nothing more", async () => {
		const player = await makeViewer();
		const { id } = await start(player.userId);
		expect(await (await confirm(player.userId, id)).json()).toEqual({
			result: "paid",
		});
		expect(await (await confirm(player.userId, id)).json()).toEqual({
			result: "repeat",
		});
		expect(await adPay(player.oid)).toEqual({ entries: 1, gems: 10, paid: 1 });
	});
});
