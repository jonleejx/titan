/// <reference types="bun" />
// A refused order closed its own window: the offer had left the list that was
// read again, and the reason went with it.
import { describe, expect, test } from "bun:test";
import type { SupplyOffer } from "@hype/contracts/supply";

import { orderReturnPath, pickedOffer } from "./picked-offer";

const offer = (id: string, items: string[] = [], price = 100) =>
	({ id, items: items.map((item) => ({ id: item })), price }) as SupplyOffer;

describe("the offer in the order window", () => {
	test("is the one the server last described", () => {
		expect(pickedOffer([offer("a", [], 250)], offer("a"))?.price).toBe(250);
	});

	test("stays when it is sold out and off the list", () => {
		expect(pickedOffer([offer("b")], offer("a"))?.id).toBe("a");
		expect(pickedOffer([], offer("a"))?.id).toBe("a");
	});

	test("is none until one is picked", () => {
		expect(pickedOffer([offer("a")], null)).toBeNull();
	});
});

describe("signing in from the order window", () => {
	const crate = offer("a", ["crate"]);

	test("comes back to the same tab with the offer open", () => {
		expect(orderReturnPath("/supply/stock", [crate], crate)).toBe(
			"/supply/stock?item=crate"
		);
	});

	test("does not open another offer that holds the same item", () => {
		const other = offer("b", ["crate"]);
		expect(orderReturnPath("/supply", [other, crate], crate)).toBe("/supply");
	});

	test("comes back to the tab for an offer with no item", () => {
		expect(orderReturnPath("/supply", [], offer("a"))).toBe("/supply");
		expect(orderReturnPath("/supply", [], null)).toBe("/supply");
	});
});
