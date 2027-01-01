// Gems for a key (#6574): what the key trades for in metal, the exchange's own
// margin, the cap on a sudden jump, and the shop's ratio when the market price
// is missing, old or strange.
import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";

import { specKey } from "@hype/contracts/tf2-trading/item-spec";
import { mongoose, StockModel, Tf2ItemPriceModel } from "@hype/db";
import {
	clearTestDatabase,
	resetTestDatabase,
	SERVER_TEST_DB_URL,
} from "../../testing/db";
import {
	BUY_GEMS_PER_REFINED,
	WITHDRAW_GEMS_PER_REFINED,
} from "../commerce/constants";
import { withdrawPrice } from "../commerce/item-stock";
import {
	gemsPerKey,
	KEY_MAX_OF_SHOP,
	KEY_MAX_RISE,
	keyGemRate,
	marketScrapOf,
} from "./key-rate";
import { botRates } from "./products";

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;
const NOW = Date.now();

/** What a key trades for: 74.11 refined. */
const MARKET = 667;
/** 169 cents for a key and 4 for a refined: 42.25 refined. */
const SHOP_GEMS = 38_025;

/** A row read `ageMs` ago; `days` are the earlier days, the last is yesterday. */
const rowOf = (
	scrap: number | null,
	days: readonly number[] = [MARKET, MARKET],
	ageMs = 0
) => ({
	fetchedAt: new Date(NOW - ageMs),
	saleHighs: days.map((high, index) => ({
		at: new Date(NOW - ageMs - (days.length - index) * DAY_MS),
		scrap: high,
	})),
	scrap,
});

const gemsFor = (row: Parameters<typeof marketScrapOf>[0]) =>
	gemsPerKey(169, 4, marketScrapOf(row, NOW));

async function store(row: ReturnType<typeof rowOf>) {
	const spec = { defindex: 5021, quality: "unique" } as const;
	const later = new Date(NOW + DAY_MS);
	await Tf2ItemPriceModel.create({
		...row,
		expiresAt: later,
		key: specKey(spec),
		nextFetchAt: later,
		priority: 0,
		spec,
	});
}

beforeAll(async () => {
	await mongoose.connect(process.env.TRADEBOT_TEST_DB ?? SERVER_TEST_DB_URL);
	await resetTestDatabase();
}, 60_000);

beforeEach(async () => {
	await Promise.all([
		StockModel.deleteMany({}),
		Tf2ItemPriceModel.deleteMany({}),
	]);
	await StockModel.create([
		{ priceCents: 169, quantity: 10, type: "key" },
		{ priceCents: 4, quantity: 100, type: "refined" },
	]);
});

afterAll(async () => {
	await clearTestDatabase();
	await mongoose.disconnect();
});

test("a key brings the gems of the metal it trades for", async () => {
	await store(rowOf(MARKET));
	const rates = await botRates();
	expect(rates.gemsPerKey).toBe(66_700);
	expect(rates.gemsPerKey).toBe((MARKET / 9) * rates.gemsPerRefined);
	// 14 keys is the most that stays under one exchange order's maximum.
	expect(rates.maxKeys).toBe(14);
});

test("no row at all: the shop's ratio, as before", async () => {
	expect(await keyGemRate()).toBe(SHOP_GEMS);
});

test.each([450, 569, MARKET, 700])(
	"at %p scrap a key bought back with its own gems costs a tenth more",
	(scrap) => {
		const gems = gemsFor(rowOf(scrap, [scrap, scrap]));
		expect(gems).toBe(scrap * 100);
		expect(gems).toBeLessThanOrEqual(withdrawPrice(scrap) * 0.9);
	}
);

test("a price pushed up to the cap still buys back less metal than the key cost", () => {
	const gems = gemsFor(rowOf(MARKET * 1.5));
	expect(gems / WITHDRAW_GEMS_PER_REFINED).toBeLessThan(MARKET / 9);
	expect(KEY_MAX_RISE * BUY_GEMS_PER_REFINED).toBeLessThan(
		WITHDRAW_GEMS_PER_REFINED
	);
});

test("a sudden jump counts for 5% over the lowest earlier day, on every read", async () => {
	// 667 * 1.05 = 700.35 scrap. A day already pushed up doesn't raise it.
	await store(rowOf(760, [MARKET, 740, 760]));
	expect(await keyGemRate()).toBe(70_035);
	expect(await keyGemRate()).toBe(70_035);
});

test("a rise that lasts counts in full, a drop at once", () => {
	expect(gemsFor(rowOf(740, [735, 740, 740]))).toBe(74_000);
	expect(gemsFor(rowOf(600))).toBe(60_000);
	// Also under the shop's ratio: a key worth less brings less.
	expect(gemsFor(rowOf(300))).toBe(30_000);
});

test("the limit is twice the shop's ratio, however long the price lasts", () => {
	const most = SHOP_GEMS * KEY_MAX_OF_SHOP;
	expect(gemsFor(rowOf(760, [760, 760]))).toBe(76_000);
	expect(gemsFor(rowOf(761, [761, 761]))).toBe(SHOP_GEMS);
	for (const scrap of [1, 190, 500, 760, 761, 6670, 1e9]) {
		const gems = gemsFor(rowOf(scrap, [scrap, scrap]));
		expect(gems).toBeGreaterThan(0);
		expect(gems).toBeLessThanOrEqual(most);
	}
});

test.each([
	["nobody read it yet", { ...rowOf(MARKET), fetchedAt: null }],
	["read over a day ago", rowOf(MARKET, undefined, 25 * HOUR_MS)],
	["no price", rowOf(null)],
	["a price of 0", rowOf(0)],
	["a price below 0", rowOf(-MARKET)],
	["no number", rowOf(Number.NaN)],
	["a tenth of the real price", rowOf(66.7)],
	["no earlier days", rowOf(MARKET, [])],
	["one earlier day", rowOf(MARKET, [MARKET])],
	["a row without days", { fetchedAt: new Date(NOW), scrap: MARKET }],
])("the shop's ratio counts: %s", (_, row) => {
	expect(gemsFor(row)).toBe(SHOP_GEMS);
});

test.each([
	["key", 0],
	["refined", 0],
] as const)(
	"no shop price for the %s: no key is taken, whatever the market says",
	async (type, priceCents) => {
		await store(rowOf(MARKET));
		await StockModel.updateOne({ type }, { priceCents });
		expect(await botRates()).toMatchObject({ gemsPerKey: 0, maxKeys: 0 });
	}
);
