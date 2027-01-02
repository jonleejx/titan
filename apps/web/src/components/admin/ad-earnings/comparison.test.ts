/// <reference types="bun" />
import { describe, expect, test } from "bun:test";
import type { AdEarningsRow } from "@hype/contracts/ad-earnings";

import { comparisonLines } from "./comparison";

const row = (patch: Partial<AdEarningsRow>): AdEarningsRow => ({
	day: "2026-12-24",
	earned: null,
	opened: null,
	payer: "Example",
	place: "web",
	requests: null,
	shown: null,
	source: "slot",
	...patch,
});
const usd = (cents: number) => [{ cents, currency: "USD" }];

describe("comparisonLines", () => {
	test("compares two networks per 1,000 requests and times shown", () => {
		const [first, second] = comparisonLines([
			row({ earned: usd(200), opened: 8, requests: 2000, shown: 800 }),
			row({
				earned: usd(300),
				opened: 5,
				payer: "Other",
				requests: 1000,
				shown: 1000,
			}),
		]);
		expect(first).toMatchObject({
			earnedPerRequests: { days: 1, of: 1, value: usd(100) },
			earnedPerShown: { value: usd(250) },
			filled: { value: 0.4 },
			openedShare: { value: 0.01 },
			payer: "Example",
			requests: 2000,
		});
		expect(second).toMatchObject({
			earnedPerRequests: { value: usd(300) },
			filled: { value: 1 },
			payer: "Other",
		});
	});

	test("a day without one of the two numbers is left out of both", () => {
		const [line] = comparisonLines([
			row({ earned: usd(100), requests: 1000 }),
			row({ day: "2026-12-23", earned: usd(900) }),
			row({ day: "2026-12-22", requests: 5000 }),
		]);
		expect(line?.earnedPerRequests).toEqual({
			days: 1,
			of: 3,
			value: usd(100),
		});
		expect(line?.earnedPerShown).toEqual({ days: 0, of: 3, value: null });
	});

	test("nothing to divide by has no result, and a reported 0 stays 0", () => {
		const [line] = comparisonLines([
			row({ earned: usd(0), opened: 0, requests: 10, shown: 0 }),
		]);
		expect(line).toMatchObject({
			earnedPerRequests: { value: usd(0) },
			earnedPerShown: { value: null },
			filled: { value: 0 },
			openedShare: { value: null },
		});
	});

	test("keeps currencies apart", () => {
		const [line] = comparisonLines([
			row({ earned: usd(100), requests: 500 }),
			row({
				day: "2026-12-23",
				earned: [{ cents: 50, currency: "EUR" }],
				requests: 500,
			}),
		]);
		expect(line?.earnedPerRequests.value).toEqual([
			{ cents: 50, currency: "EUR" },
			{ cents: 100, currency: "USD" },
		]);
	});

	test("a sponsor's one payment goes over every day its line was shown", () => {
		const [line] = comparisonLines([
			row({ earned: usd(1000), payer: null, shown: 100, source: "home" }),
			row({ day: "2026-12-23", payer: null, shown: 900, source: "home" }),
		]);
		expect(line).toMatchObject({
			earnedPerRequests: { value: null },
			earnedPerShown: { days: 2, of: 2, value: usd(1000) },
			requests: null,
		});
	});

	test("leaves sponsored servers out", () => {
		expect(
			comparisonLines([
				row({ earned: usd(500), payer: null, source: "server" }),
			])
		).toEqual([]);
	});
});
