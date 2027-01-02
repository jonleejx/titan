import { describe, expect, test } from "bun:test";
import { STAFF_PURCHASE_FILTERS } from "@hype/contracts/sponsored-server-shop";

import {
	canRetrySetup,
	FILTER_OPTIONS,
	filterOf,
	pagesOf,
	paidLine,
} from "./bought-model";

const AT = "2027-02-01T00:00:00.000Z";

const lineOf = (over: Partial<Parameters<typeof paidLine>[0]>) =>
	paidLine({
		cancelAtPeriodEnd: false,
		endedAt: null,
		endReason: null,
		paidUntil: AT,
		payment: "paid",
		...over,
	});

describe("filters", () => {
	test("every filter of the API has a chip", () => {
		expect(FILTER_OPTIONS.map(({ value }) => value).sort()).toEqual(
			[...STAFF_PURCHASE_FILTERS].sort()
		);
	});

	test("an unknown one in the address shows the current servers", () => {
		expect(filterOf("problem")).toBe("problem");
		expect(filterOf("toString")).toBe("current");
		expect(filterOf("")).toBe("current");
	});
});

test("an empty list has one page", () => {
	expect(pagesOf({ pageSize: 25, total: 0 })).toBe(1);
	expect(pagesOf({ pageSize: 25, total: 25 })).toBe(1);
	expect(pagesOf({ pageSize: 25, total: 26 })).toBe(2);
});

test("only a stopped setup of a paid server can start again", () => {
	expect(canRetrySetup({ payment: "paid", setup: "failed" })).toBe(true);
	expect(canRetrySetup({ payment: "overdue", setup: "failed" })).toBe(false);
	expect(canRetrySetup({ payment: "paid", setup: "ready" })).toBe(false);
});

describe("paidLine", () => {
	test("says what comes after the paid time", () => {
		expect(lineOf({})).toEqual({
			after: "then it renews",
			at: AT,
			before: "Paid until",
		});
		expect(lineOf({ cancelAtPeriodEnd: true }).after).toBe("then it ends");
	});

	test("an overdue server promises nothing", () => {
		expect(lineOf({ payment: "overdue" })).toEqual({
			after: "",
			at: AT,
			before: "Was paid until",
		});
	});

	test("one that nobody paid has no paid time", () => {
		expect(lineOf({ paidUntil: null, payment: "unpaid" }).before).toBe(
			"Not paid yet"
		);
		expect(
			lineOf({
				endedAt: AT,
				endReason: "unpaid",
				paidUntil: null,
				payment: "ended",
			})
		).toEqual({ after: "never paid", at: AT, before: "Ended" });
	});
});
