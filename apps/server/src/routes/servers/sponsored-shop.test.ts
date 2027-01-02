// Buying a sponsored server (titantf/titan#672), the routes: nothing is sold
// while selling is off, and a purchase is its buyer's only. The checkout and
// what Alchemy says: services/servers/sponsored/shop.
import {
	afterAll,
	afterEach,
	beforeAll,
	beforeEach,
	describe,
	expect,
	test,
} from "bun:test";
import type {
	ServerPurchase,
	ServerPurchases,
	ServerShop,
	StaffServerPurchases,
} from "@hype/contracts/sponsored-server-shop";

import { setAgeChecksForTests } from "../../lib/age-checks";
import {
	connect,
	db,
	disconnect,
	PLAYER_ID,
	PLAYER_STEAM,
	send,
} from "./admin/maps-commands.testing";
import {
	admin,
	freshMaps,
	friend,
	mod,
	owner,
	refusalOf,
	sponsoredServer,
	staff,
} from "./sponsored-maps.testing";

const { mongoose, ServerPurchaseModel } = db;

const SHOP = "/sponsored/shop";
const PURCHASES = "/sponsored/purchases";
const STAFF = "/admin/sponsored-purchases";
const NOT_FOUND = { code: "NOT_FOUND", status: 404 };
const INPUT = {
	email: "buyer@example.com",
	monthlyCents: 2000,
	name: "My server",
	placeId: "malaysiawest",
	sizeId: "standard",
	templateId: "0123456789abcdef01234567",
};

const ENV_KEYS = [
	"SPONSORED_SALES",
	"ALCHEMY_API_URL",
	"ALCHEMY_SHOP_API_KEY",
	"ALCHEMY_WEBHOOK_SECRET",
];
const oldEnv = new Map(ENV_KEYS.map((key) => [key, process.env[key]]));
const realFetch = globalThis.fetch;
let calls = 0;

/** A paid server that is set up: nothing about it has to be read again. */
async function bought(over: Record<string, unknown> = {}): Promise<string> {
	const { _id } = await ServerPurchaseModel.create({
		alchemyId: String(new mongoose.Types.ObjectId()),
		monthlyCents: 2000,
		name: "My server",
		paidUntil: new Date(Date.now() + 20 * 86_400_000),
		payment: "paid",
		placeId: "malaysiawest",
		placeName: "Kuala Lumpur, Malaysia",
		requestKey: crypto.randomUUID(),
		setup: "ready",
		sizeId: "standard",
		sizeName: "Standard",
		steamId: PLAYER_STEAM,
		templateId: new mongoose.Types.ObjectId(),
		userId: PLAYER_ID,
		...over,
	});
	return String(_id);
}

const json = async <T>(res: Response) => (await res.json()) as T;

beforeAll(async () => {
	await connect();
	globalThis.fetch = Object.assign(
		() => {
			calls += 1;
			return Promise.reject(new TypeError("no calls in this file"));
		},
		{ preconnect: realFetch.preconnect }
	);
}, 60_000);
beforeEach(async () => {
	await freshMaps();
	for (const key of ENV_KEYS) {
		delete process.env[key];
	}
	calls = 0;
});
afterAll(async () => {
	globalThis.fetch = realFetch;
	for (const [key, value] of oldEnv) {
		if (value === undefined) {
			delete process.env[key];
		} else {
			process.env[key] = value;
		}
	}
	await disconnect();
});

describe("while selling is off", () => {
	test("the shop is closed and nothing is asked of Alchemy", async () => {
		const res = await send(owner, "GET", SHOP);
		expect(res.status).toBe(200);
		expect((await json<ServerShop>(res)).open).toBe(false);
		expect(calls).toBe(0);
	});

	test("buying is refused and leaves no row", async () => {
		const res = await send(owner, "POST", PURCHASES, INPUT);
		expect(await refusalOf(res)).toEqual({ code: "SHOP_CLOSED", status: 409 });
		expect(await ServerPurchaseModel.countDocuments({})).toBe(0);
		expect(calls).toBe(0);
	});

	test("one setting alone does not open it", async () => {
		process.env.SPONSORED_SALES = "on";
		const shop = await json<ServerShop>(await send(owner, "GET", SHOP));
		expect(shop.open).toBe(false);
		const res = await send(owner, "POST", PURCHASES, INPUT);
		expect(await refusalOf(res)).toEqual({ code: "SHOP_CLOSED", status: 409 });
		expect(calls).toBe(0);
	});
});

describe("what a purchase needs", () => {
	test("an Idempotency-Key", async () => {
		const res = await owner.request(PURCHASES, {
			body: JSON.stringify(INPUT),
			headers: { "content-type": "application/json" },
			method: "POST",
		});
		expect(res.status).toBe(400);
	});

	test("a whole and sensible form", async () => {
		for (const wrong of [
			{ email: "nobody" },
			{ monthlyCents: 0 },
			{ monthlyCents: 19.5 },
			{ name: " a " },
			{ placeId: "../admin" },
			{ sizeId: "" },
			{ templateId: "x" },
		]) {
			// biome-ignore lint/performance/noAwaitInLoops: one request at a time
			const res = await send(owner, "POST", PURCHASES, { ...INPUT, ...wrong });
			expect(res.status, JSON.stringify(wrong)).toBe(400);
		}
	});
});

describe("18 and over", () => {
	afterEach(() => setAgeChecksForTests(false));

	test("to buy and to pay, not to look", async () => {
		const id = await bought({ payment: "unpaid", setup: "waiting" });
		setAgeChecksForTests(true);
		const refused = { code: "ADULT_CONFIRMATION_REQUIRED", status: 403 };
		const buy = await send(owner, "POST", PURCHASES, INPUT);
		expect(await refusalOf(buy)).toEqual(refused);
		const pay = await send(owner, "POST", `${PURCHASES}/${id}/checkout`);
		expect(await refusalOf(pay)).toEqual(refused);
		expect((await send(owner, "GET", PURCHASES)).status).toBe(200);
	});
});

describe("whose purchase it is", () => {
	test("the buyer sees it, also while selling is off", async () => {
		const id = await bought();
		const list = await json<ServerPurchases>(
			await send(owner, "GET", PURCHASES)
		);
		expect(list.items.map((item) => item.id)).toEqual([id]);
		const one = await send(owner, "GET", `${PURCHASES}/${id}`);
		expect(await json<ServerPurchase>(one)).toMatchObject({
			checkoutUrl: null,
			id,
			monthlyCents: 2000,
			payment: "paid",
			setup: "ready",
		});
		expect(calls).toBe(0);
	});

	test("anybody else gets 404, root included, and cannot stop it", async () => {
		const id = await bought();
		for (const app of [friend, staff]) {
			const answers = [
				// biome-ignore lint/performance/noAwaitInLoops: one person at a time
				await send(app, "GET", `${PURCHASES}/${id}`),
				await send(app, "POST", `${PURCHASES}/${id}/renewal`, {
					renews: false,
				}),
			];
			expect(await Promise.all(answers.map(refusalOf))).toEqual([
				NOT_FOUND,
				NOT_FOUND,
			]);
			const list = await json<ServerPurchases>(
				await send(app, "GET", PURCHASES)
			);
			expect(list.items).toEqual([]);
		}
		expect(calls).toBe(0);
	});

	test("one that is over has no renewal to change", async () => {
		const id = await bought({
			endedAt: new Date(),
			endReason: "over",
			payment: "ended",
		});
		const res = await send(owner, "POST", `${PURCHASES}/${id}/renewal`, {
			renews: true,
		});
		expect((await refusalOf(res)).status).toBe(409);
		expect(calls).toBe(0);
	});

	test("its panel shows the price to the buyer only", async () => {
		const serverId = await sponsoredServer();
		const path = `/sponsored/${serverId}/purchase`;
		interface Answer {
			purchase: ServerPurchase | null;
		}
		const none = await json<Answer>(await send(owner, "GET", path));
		expect(none.purchase).toBeNull();

		const id = await bought({
			gameServerId: new mongoose.Types.ObjectId(serverId),
		});
		const mine = await json<Answer>(await send(owner, "GET", path));
		expect(mine.purchase).toMatchObject({ id, serverId });
		const roots = await json<Answer>(await send(staff, "GET", path));
		expect(roots.purchase).toBeNull();
		expect(await refusalOf(await send(friend, "GET", path))).toEqual(NOT_FOUND);
	});
});

describe("staff", () => {
	test("admins see who bought what and why selling is closed; mods do not", async () => {
		const id = await bought();
		const over = await bought({
			endedAt: new Date(),
			endReason: "over",
			payment: "ended",
		});
		expect((await send(mod, "GET", STAFF)).status).toBe(403);
		const now = await json<StaffServerPurchases>(
			await send(admin, "GET", STAFF)
		);
		expect(now.problem).toBeTruthy();
		expect(now.total).toBe(1);
		expect(now.items[0]).toMatchObject({
			id,
			ownerName: "Requester",
			ownerSteamId: PLAYER_STEAM,
		});
		const ended = await json<StaffServerPurchases>(
			await send(admin, "GET", `${STAFF}?filter=ended`)
		);
		expect(ended.items.map((item) => item.id)).toEqual([over]);
		expect((await send(admin, "GET", `${STAFF}?filter=all`)).status).toBe(400);
	});

	test("a stopped setup starts again, a finished one does not", async () => {
		const ready = await bought();
		const no = await send(admin, "POST", `${STAFF}/${ready}/retry`);
		expect(await refusalOf(no)).toEqual({ code: "NOT_RETRYABLE", status: 409 });

		const stopped = await bought({
			setup: "failed",
			setupMessage: "No answer",
		});
		const yes = await send(admin, "POST", `${STAFF}/${stopped}/retry`);
		expect(yes.status).toBe(200);
		const row = await ServerPurchaseModel.findById(stopped).lean();
		expect(row?.setup).not.toBe("failed");
		expect(row?.setup).not.toBe("ready");
	});
});
