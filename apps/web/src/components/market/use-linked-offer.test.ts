/// <reference types="bun" />

// The offer of a notification far down the list (#3322): the list reads on
// until the offer is there.
import { describe, expect, test } from "bun:test";

import { linkedOfferStep, MAX_OFFERS_READ } from "./use-linked-offer";

const ID = "65a1b2c3d4e5f60718293a4b";
const others = (count: number) =>
	Array.from({ length: count }, (_, at) => `offer-${at}`);

const pages = {
	answered: true,
	hasNextPage: true,
	isFetchingNextPage: false,
	isFetchNextPageError: false,
};

describe("the offer an address names", () => {
	test("is shown as soon as it is in the list", () => {
		expect(linkedOfferStep(ID, [...others(10), ID], pages)).toBe("show");
		expect(
			linkedOfferStep(ID, [ID], { ...pages, isFetchingNextPage: true })
		).toBe("show");
	});

	test("is looked for on the next page, one page at a time", () => {
		expect(linkedOfferStep(ID, others(10), pages)).toBe("load");
		expect(
			linkedOfferStep(ID, others(10), { ...pages, isFetchingNextPage: true })
		).toBe("wait");
	});

	test("a page that failed is not asked for again and again", () => {
		expect(
			linkedOfferStep(ID, others(10), { ...pages, isFetchNextPageError: true })
		).toBe("wait");
	});

	test("counts as answered only when no page has it", () => {
		const last = { ...pages, hasNextPage: false };
		expect(linkedOfferStep(ID, others(25), last)).toBe("history");
		expect(linkedOfferStep(ID, [], last)).toBe("history");
		// The sent and history lists have nowhere else to look.
		expect(linkedOfferStep(ID, others(25), { ...last, answered: false })).toBe(
			"stop"
		);
	});

	test("a very long list is not loaded whole", () => {
		expect(linkedOfferStep(ID, others(MAX_OFFERS_READ), pages)).toBe("stop");
	});
});
