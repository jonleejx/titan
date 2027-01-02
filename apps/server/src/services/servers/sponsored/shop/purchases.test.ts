// Buying a server against a fake Alchemy (titantf/titan#672): one press is one
// server whatever happens to the answer, nobody gets more than they may have,
// and a purchase is its buyer's only.
import {
	afterAll,
	afterEach,
	beforeAll,
	beforeEach,
	describe,
	expect,
	test,
} from "bun:test";
import { mongoose, ServerPurchaseModel, ServerTemplateModel } from "@hype/db";

import {
	clearTestDatabase,
	resetTestDatabase,
	SERVER_TEST_DB_URL,
} from "../../../../testing/db";
import { roleTitleSyncsSettled } from "../../../titles/role-sync-soon";
import { codeOf } from "./checkout";
import {
	addPurchase,
	addServer,
	alchemy,
	BUYER,
	BUYER_STEAM,
	callList,
	DAY,
	offeredTemplate,
	PRICE,
	pay,
	readPurchase,
	startAlchemy,
	stopAlchemy,
} from "./fakes.testing";
import {
	buyServer,
	myPurchases,
	payPurchase,
	purchaseOf,
	purchaseOfServer,
	serverShop,
	setRenewal,
} from "./purchases";

const EMAIL = "buyer@example.com";
const SELL = "POST /partner/servers";
const ME = String(BUYER);
const caller = { id: ME, steamId: BUYER_STEAM };
let templateId = "";

const buy = (requestKey = "first-press", over: Record<string, unknown> = {}) =>
	buyServer(
		caller,
		{
			email: EMAIL,
			monthlyCents: PRICE,
			name: "My server",
			placeId: "malaysiawest",
			sizeId: "spark",
			templateId,
			...over,
		},
		requestKey
	);

/** The code something was refused with; "" when it worked. */
const refusedWith = (work: Promise<unknown>): Promise<string> =>
	work.then(
		() => "",
		(error: unknown) => codeOf(error) || String(error)
	);

/** Checkouts Alchemy was asked for. */
const sells = () => callList().filter((call) => call === SELL).length;
const rows = () => ServerPurchaseModel.countDocuments({});

/** The one server at Alchemy. */
function onlyServer() {
	const [server, ...more] = alchemy.servers.values();
	if (!server || more.length > 0) {
		throw new Error(`${alchemy.servers.size} servers at Alchemy, not one`);
	}
	return server;
}

/** The page may ask Alchemy about this purchase again. */
const waitALittle = (id: string) =>
	ServerPurchaseModel.updateOne(
		{ _id: id },
		{ $set: { checkedAt: new Date(Date.now() - 60_000) } }
	);

beforeAll(async () => {
	await mongoose.connect(SERVER_TEST_DB_URL);
	await resetTestDatabase();
	await Promise.all(
		[ServerPurchaseModel, ServerTemplateModel].map((m) => m.syncIndexes())
	);
}, 60_000);
beforeEach(async () => {
	await clearTestDatabase();
	startAlchemy();
	templateId = await offeredTemplate();
});
afterEach(() => roleTitleSyncsSettled());
afterAll(async () => {
	stopAlchemy();
	await clearTestDatabase();
	await mongoose.disconnect();
});

describe("the shop", () => {
	test("shows what can be bought", async () => {
		expect(await serverShop()).toMatchObject({
			open: true,
			places: [{ city: "Kuala Lumpur", id: "malaysiawest" }],
			prices: [
				{ monthlyCents: PRICE, placeId: "malaysiawest", sizeId: "spark" },
			],
			sizes: [{ id: "spark" }],
			templates: [{ id: templateId, name: "MvM" }],
		});
	});

	test("is closed while selling is off, and nobody is asked", async () => {
		process.env.SPONSORED_SALES = "off";
		expect((await serverShop()).open).toBe(false);
		expect(await refusedWith(buy())).toBe("SHOP_CLOSED");
		expect(alchemy.calls).toEqual([]);
		expect(await rows()).toBe(0);
	});

	test("is closed without prices and without a template", async () => {
		alchemy.isDown = true;
		expect((await serverShop()).open).toBe(false);
		alchemy.isDown = false;
		await ServerTemplateModel.updateMany({}, { $set: { sponsorPick: false } });
		expect((await serverShop()).open).toBe(false);
	});
});

describe("one press", () => {
	test("makes one server and says where to pay", async () => {
		const bought = await buy("first-press", { email: " Buyer@Example.com " });
		const server = onlyServer();
		expect(bought).toMatchObject({
			checkoutUrl: `https://pay.example/${server.id}`,
			monthlyCents: PRICE,
			payment: "unpaid",
			place: "Kuala Lumpur, Malaysia",
			setup: "waiting",
			size: "Spark",
		});
		expect(server.externalRef).toBe(bought.id);
		const sent = alchemy.calls.find((call) => call.path === "/partner/servers");
		expect(sent?.body).toMatchObject({
			customerEmail: EMAIL,
			location: "malaysiawest",
			planId: "spark",
			variables: { SRCDS_HOSTNAME: "My server", SRCDS_MAXPLAYERS: "32" },
		});
		expect(String(sent?.body?.successUrl)).toEndWith(
			`/servers/sponsored/purchases/${bought.id}?paid=1`
		);
		const row = await readPurchase(bought.id);
		expect(row.alchemyId).toBe(server.id);
		expect(JSON.stringify(row).toLowerCase()).not.toContain(EMAIL);
	});

	test("sent again is the same purchase, also after selling stopped", async () => {
		const first = await buy();
		process.env.SPONSORED_SALES = "off";
		expect(await buy()).toEqual(first);
		expect(sells()).toBe(1);
		expect(await rows()).toBe(1);
	});

	test("that arrives twice at once is one purchase", async () => {
		const [a, b] = await Promise.all([buy(), buy()]);
		expect(a.id).toBe(b.id);
		expect(a.checkoutUrl).toBe(`https://pay.example/${onlyServer().id}`);
		expect(b.checkoutUrl).toBe(a.checkoutUrl);
		expect(await rows()).toBe(1);
	});
});

describe("an answer that got lost", () => {
	test("is found by the purchase and asked for again", async () => {
		alchemy.losesAnswers = 1;
		const bought = await buy();
		expect(bought.payment).toBe("unpaid");
		expect(bought.checkoutUrl).toBe(`https://pay.example/${onlyServer().id}`);
		expect(callList().slice(-3)).toEqual([SELL, "GET /servers", SELL]);
	});

	test("more than once: the purchase waits, and the next press goes on", async () => {
		alchemy.losesAnswers = 2;
		expect(await refusedWith(buy())).toBe("SHOP_BUSY");
		const [waiting] = (await myPurchases(ME)).items;
		expect(waiting).toMatchObject({ checkoutUrl: null, payment: "opening" });
		const bought = await buy();
		expect(bought.id).toBe(waiting?.id ?? "");
		expect(bought.checkoutUrl).toBe(`https://pay.example/${onlyServer().id}`);
		expect(await rows()).toBe(1);
	});

	test("from an Alchemy that is down leaves a purchase to go on with", async () => {
		// The prices were read before, so only the checkout fails.
		await serverShop();
		alchemy.isDown = true;
		expect(await refusedWith(buy())).toBe("SHOP_BUSY");
		expect(alchemy.servers.size).toBe(0);
		alchemy.isDown = false;
		expect((await buy()).payment).toBe("unpaid");
		expect(onlyServer().status).toBe("pending_payment");
		expect(await rows()).toBe(1);
	});

	test("and was paid meanwhile: paid, with nothing left to pay", async () => {
		alchemy.losesAnswers = 2;
		await refusedWith(buy());
		pay(onlyServer());
		expect(await buy()).toMatchObject({
			checkoutUrl: null,
			payment: "paid",
			setup: "machine",
		});
	});
});

describe("paying later", () => {
	test("gets a payment page that still works", async () => {
		const { id } = await buy();
		alchemy.checkouts = 2;
		const again = await payPurchase(ME, id);
		const url = `https://pay.example/${onlyServer().id}?again=2`;
		expect(again).toMatchObject({ checkoutUrl: url, payment: "unpaid" });
		expect((await readPurchase(id)).checkoutUrl).toBe(url);
	});

	test("finds the server of a lost answer, without the e-mail", async () => {
		alchemy.losesAnswers = 2;
		await refusedWith(buy());
		const [waiting] = (await myPurchases(ME)).items;
		const paying = await payPurchase(ME, waiting?.id ?? "");
		expect(paying.payment).toBe("unpaid");
		expect(paying.checkoutUrl).toContain(onlyServer().id);
	});

	test("is refused after the price changed: the new one was not agreed to", async () => {
		const { id } = await buy();
		await ServerPurchaseModel.updateOne(
			{ _id: id },
			{ $set: { monthlyCents: PRICE - 100 } }
		);
		expect(await refusedWith(payPurchase(ME, id))).toBe("PRICE_CHANGED");
	});

	test("has nothing to pay once it is paid", async () => {
		const { id } = await buy();
		pay(onlyServer());
		expect(await payPurchase(ME, id)).toMatchObject({
			checkoutUrl: null,
			payment: "paid",
		});
	});

	test("waits when Alchemy does not know the purchase yet", async () => {
		await serverShop();
		alchemy.isDown = true;
		await refusedWith(buy());
		const [waiting] = (await myPurchases(ME)).items;
		alchemy.isDown = false;
		expect(await refusedWith(payPurchase(ME, waiting?.id ?? ""))).toBe(
			"SHOP_BUSY"
		);
	});

	test("is its buyer's only, and not while selling is off", async () => {
		const { id } = await buy();
		const other = String(new mongoose.Types.ObjectId());
		expect(await refusedWith(payPurchase(other, id))).toBe("NOT_FOUND");
		process.env.SPONSORED_SALES = "off";
		expect(await refusedWith(payPurchase(ME, id))).toBe("SHOP_CLOSED");
	});
});

describe("what is refused", () => {
	test("leaves no purchase when it is known before the checkout", async () => {
		expect(await refusedWith(buy("a", { monthlyCents: PRICE - 1 }))).toBe(
			"PRICE_CHANGED"
		);
		expect(await refusedWith(buy("b", { sizeId: "giant" }))).toBe(
			"SHOP_SOLD_OUT"
		);
		const own = await ServerTemplateModel.create({ name: "Staff only" });
		expect(await refusedWith(buy("c", { templateId: String(own._id) }))).toBe(
			"TEMPLATE_NOT_OFFERED"
		);
		expect(await rows()).toBe(0);
		expect(sells()).toBe(0);
	});

	test("by Alchemy ends the purchase, and another press can buy", async () => {
		for (const [refuses, code] of [
			["capacity_unavailable", "SHOP_SOLD_OUT"],
			["billing_disabled", "SHOP_PAUSED"],
		] as const) {
			alchemy.refuses = refuses;
			// biome-ignore lint/performance/noAwaitInLoops: one press at a time
			expect(await refusedWith(buy(refuses))).toBe(code);
		}
		expect(
			await ServerPurchaseModel.countDocuments({ payment: { $ne: "ended" } })
		).toBe(0);
		expect(await rows()).toBe(2);
		expect((await myPurchases(ME)).items).toEqual([]);
		alchemy.refuses = null;
		expect((await buy("later")).payment).toBe("unpaid");
	});
});

describe("how many", () => {
	const paidRow = () => ({
		paidUntil: new Date(Date.now() + 20 * DAY),
		payment: "paid" as const,
		setup: "ready" as const,
	});
	const add = (count: number, over: Record<string, unknown> = {}) =>
		Promise.all(Array.from({ length: count }, () => addPurchase(over)));

	test("three unpaid or five in all; ended ones do not count", async () => {
		await add(6, { endedAt: new Date(), payment: "ended" });
		await add(3);
		expect(await refusedWith(buy())).toBe("SHOP_LIMIT");
		await ServerPurchaseModel.updateMany({ payment: "unpaid" }, paidRow());
		expect(await refusedWith(buy("fourth"))).toBe("");
		await add(1, paidRow());
		expect(await refusedWith(buy("sixth"))).toBe("SHOP_LIMIT");
	});

	test("other presses at once never make one too many", async () => {
		await add(2);
		const codes = await Promise.all(
			["a", "b", "c"].map((key) => refusedWith(buy(key)))
		);
		const made = codes.filter((code) => code === "").length;
		expect(made).toBeLessThanOrEqual(1);
		expect(codes.filter((code) => code === "SHOP_LIMIT")).toHaveLength(
			3 - made
		);
		expect(await rows()).toBe(2 + made);
		expect(alchemy.servers.size).toBe(made);
	});
});

describe("my purchases", () => {
	test("are mine only", async () => {
		const gameServerId = new mongoose.Types.ObjectId();
		const id = await addPurchase({ gameServerId });
		const other = String(new mongoose.Types.ObjectId());
		expect(await refusedWith(purchaseOf(other, id))).toBe("NOT_FOUND");
		expect(await refusedWith(setRenewal(other, id, false))).toBe("NOT_FOUND");
		expect((await myPurchases(other)).items).toEqual([]);
		const serverId = String(gameServerId);
		expect(await purchaseOfServer(other, serverId)).toBeNull();
		expect((await purchaseOfServer(ME, serverId))?.id).toBe(id);
		expect(alchemy.calls).toEqual([]);
	});

	test("are read again while they change, not with every look", async () => {
		const { id } = await buy();
		pay(onlyServer());
		const before = alchemy.calls.length;
		expect((await purchaseOf(ME, id)).payment).toBe("unpaid");
		expect(alchemy.calls).toHaveLength(before);
		await waitALittle(id);
		expect((await purchaseOf(ME, id)).payment).toBe("paid");
		expect(alchemy.calls).toHaveLength(before + 1);
	});

	test("show what we know while Alchemy does not answer", async () => {
		const { id } = await buy();
		await waitALittle(id);
		alchemy.isDown = true;
		expect((await purchaseOf(ME, id)).payment).toBe("unpaid");
	});
});

describe("the monthly payment", () => {
	test("can be stopped and taken up again", async () => {
		const { id } = await buy();
		pay(onlyServer());
		await waitALittle(id);
		await purchaseOf(ME, id);
		expect((await setRenewal(ME, id, false)).cancelAtPeriodEnd).toBe(true);
		expect(onlyServer().billing.cancelAtPeriodEnd).toBe(true);
		expect((await setRenewal(ME, id, true)).cancelAtPeriodEnd).toBe(false);
		expect((await readPurchase(id)).payment).toBe("paid");
	});

	test("is not there before the first payment", async () => {
		const unpaid = await addPurchase();
		expect(await refusedWith(setRenewal(ME, unpaid, false))).toBe(
			"NOT_RENEWABLE"
		);
		expect(alchemy.calls).toEqual([]);
		// Alchemy knows better than our row.
		const server = addServer("another-purchase");
		const id = await addPurchase({ alchemyId: server.id, payment: "paid" });
		expect(await refusedWith(setRenewal(ME, id, false))).toBe("NOT_RENEWABLE");
	});
});
