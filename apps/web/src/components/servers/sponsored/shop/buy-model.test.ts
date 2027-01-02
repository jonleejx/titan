import { describe, expect, test } from "bun:test";

import { pickedSize, placeOptions, sizeChoices, sizeText } from "./buy-model";

const SHOP = {
	places: [
		{ city: "Helsinki", country: "Finland", id: "hel" },
		{ city: "Singapore", country: "Singapore", id: "sin" },
		{ city: "Sydney", country: "Australia", id: "syd" },
	],
	prices: [
		{ monthlyCents: 700, placeId: "hel", sizeId: "s" },
		{ monthlyCents: 1400, placeId: "hel", sizeId: "m" },
		{ monthlyCents: 1800, placeId: "sin", sizeId: "m" },
	],
	sizes: [
		{ id: "s", memoryMb: 2048, name: "Small", vcpu: 1 },
		{ id: "m", memoryMb: 4096, name: "Medium", vcpu: 2 },
		{ id: "l", memoryMb: 8192, name: "Large", vcpu: 4 },
	],
};

const shown = (placeId: string) =>
	sizeChoices(SHOP, placeId).map(({ cents, size }) => [size.id, cents]);

describe("sizeChoices", () => {
	test("the lowest price of each size while no place is picked", () => {
		expect(shown("")).toEqual([
			["s", 700],
			["m", 1400],
		]);
	});

	test("only what is sold in the place, at the price there", () => {
		expect(shown("sin")).toEqual([["m", 1800]]);
		expect(shown("syd")).toEqual([]);
	});
});

describe("pickedSize", () => {
	test("keeps the size when the new place sells it", () => {
		const choices = sizeChoices(SHOP, "hel");
		expect(pickedSize(choices, "m")?.size.id).toBe("m");
	});

	test("takes the first one when it does not", () => {
		expect(pickedSize(sizeChoices(SHOP, "sin"), "s")?.size.id).toBe("m");
		expect(pickedSize([], "s")).toBeUndefined();
	});
});

test("placeOptions leaves out a place where nothing is sold", () => {
	expect(placeOptions(SHOP)).toEqual([
		{ label: "Helsinki, Finland", note: "From $7.00 a month", value: "hel" },
		{ label: "Singapore", note: "From $18.00 a month", value: "sin" },
	]);
});

test("sizeText names the memory and the cores", () => {
	expect(sizeText({ memoryMb: 2048, vcpu: 1 })).toBe(
		"2 GB memory, 1 processor core"
	);
	expect(sizeText({ memoryMb: 1536, vcpu: 2 })).toBe(
		"1.5 GB memory, 2 processor cores"
	);
});
