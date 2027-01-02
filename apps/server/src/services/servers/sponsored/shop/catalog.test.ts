// What the shop sells, from a catalog in the shape of Alchemy's
// GET /api/catalog (titantf/titan#672).
import { afterAll, beforeEach, describe, expect, test } from "bun:test";

import {
	alchemyCatalog,
	forgetCatalog,
	pickShop,
	shopCatalog,
} from "./catalog";

const plan = (id: string, over: Record<string, unknown> = {}) => ({
	id,
	locations: ["fsn1", "malaysiawest"],
	memoryMb: 4096,
	name: id,
	priceMonthlyCents: 2399,
	recommendedFor: ["tf2"],
	sellable: true,
	vcpu: 2,
	zonePrices: {
		asia: { priceMonthlyCents: 3499 },
		eu: { priceMonthlyCents: 2399 },
	},
	...over,
});
const place = (id: string, city: string, country: string) => ({
	city,
	cloud: "x",
	country,
	flag: "x",
	id,
});
const catalog = (over: Record<string, unknown> = {}) => ({
	locationPriceZones: { fsn1: "eu", malaysiawest: "asia" },
	locations: [
		place("fsn1", "Falkenstein", "Germany"),
		place("malaysiawest", "Kuala Lumpur", "Malaysia"),
	],
	openLocations: ["fsn1", "malaysiawest"],
	plans: [
		plan("ember", {
			locations: ["fsn1"],
			memoryMb: 8192,
			zonePrices: { eu: { priceMonthlyCents: 4299 } },
		}),
		plan("spark"),
		plan("mini", { recommendedFor: ["minecraft-java"] }),
		plan("old", { sellable: false }),
	],
	...over,
});

const MINUTE = 60_000;
const realFetch = globalThis.fetch;
const oldUrl = process.env.ALCHEMY_API_URL;
let asked: string[] = [];
let answer: () => Response;

beforeEach(() => {
	asked = [];
	answer = () => Response.json(catalog());
	forgetCatalog();
	process.env.ALCHEMY_API_URL = "https://panel.example";
	globalThis.fetch = Object.assign(
		(input: Parameters<typeof fetch>[0]) => {
			asked.push(String(input));
			return Promise.resolve(answer());
		},
		{ preconnect: realFetch.preconnect }
	);
});
afterAll(() => {
	globalThis.fetch = realFetch;
	forgetCatalog();
	if (oldUrl === undefined) {
		delete process.env.ALCHEMY_API_URL;
	} else {
		process.env.ALCHEMY_API_URL = oldUrl;
	}
});

describe("what the shop sells", () => {
	test("TF2 sizes, cheapest first, with the price of each place", () => {
		expect(pickShop(catalog())).toEqual({
			places: [
				{ city: "Falkenstein", country: "Germany", id: "fsn1" },
				{ city: "Kuala Lumpur", country: "Malaysia", id: "malaysiawest" },
			],
			prices: [
				{ monthlyCents: 2399, placeId: "fsn1", sizeId: "spark" },
				{ monthlyCents: 3499, placeId: "malaysiawest", sizeId: "spark" },
				{ monthlyCents: 4299, placeId: "fsn1", sizeId: "ember" },
			],
			sizes: [
				{ id: "spark", memoryMb: 4096, name: "spark", vcpu: 2 },
				{ id: "ember", memoryMb: 8192, name: "ember", vcpu: 2 },
			],
		});
	});

	test("leaves out closed places", () => {
		const shop = pickShop(catalog({ openLocations: ["malaysiawest"] }));
		expect(shop.places.map((p) => p.id)).toEqual(["malaysiawest"]);
		expect(shop.sizes.map((s) => s.id)).toEqual(["spark"]);
	});

	test("leaves out a size that is paused in a place's price zone", () => {
		const salePauses = { addons: [], plans: [{ planId: "spark", zone: "eu" }] };
		expect(pickShop(catalog({ salePauses })).prices).toEqual([
			{ monthlyCents: 3499, placeId: "malaysiawest", sizeId: "spark" },
			{ monthlyCents: 4299, placeId: "fsn1", sizeId: "ember" },
		]);
	});

	test("never guesses a price", () => {
		const empty = { places: [], prices: [], sizes: [] };
		expect(pickShop(catalog({ locationPriceZones: {} }))).toEqual(empty);
		expect(pickShop(catalog({ locationPriceZones: undefined }))).toEqual(empty);
		expect(pickShop(null)).toEqual(empty);
		expect(pickShop({ plans: [null, 3], locations: "x" })).toEqual(empty);
	});
});

describe("the kept copy", () => {
	test("asks for every region, once in five minutes", async () => {
		await Promise.all([shopCatalog(), shopCatalog()]);
		await shopCatalog();
		expect(asked).toEqual([
			"https://panel.example/api/catalog?caps=regions-azure",
		]);
	});

	test("the last good copy stays while Alchemy is down", async () => {
		const good = await alchemyCatalog(0);
		answer = () => new Response("down", { status: 502 });
		expect(await alchemyCatalog(6 * MINUTE)).toEqual(good);
		// The next try waits, so a page does not hang on every load.
		expect(await alchemyCatalog(6 * MINUTE + 1000)).toEqual(good);
		expect(asked).toHaveLength(2);
		answer = () => Response.json(catalog({ openLocations: [] }));
		expect(await alchemyCatalog(7 * MINUTE)).toMatchObject({
			openLocations: [],
		});
	});

	test("with no copy yet there are no prices", async () => {
		answer = () => Response.json({ hello: "world" });
		await expect(shopCatalog()).rejects.toMatchObject({
			code: "PRICES_UNAVAILABLE",
			status: 503,
		});
	});
});
