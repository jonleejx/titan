import { describe, expect, test } from "bun:test";

import { dollarInputToCents, dollarsToCents } from "./money";

describe("dollar input grammar (market price / trade credits)", () => {
	test("plain amounts", () => {
		expect(dollarInputToCents("12")).toBe(1200);
		expect(dollarInputToCents("12.5")).toBe(1250);
		expect(dollarInputToCents(" $1,000.25 ")).toBe(100_025);
		expect(dollarInputToCents(0)).toBe(0);
		expect(dollarInputToCents(12.34)).toBe(1234);
		expect(dollarInputToCents(0.1 + 0.2)).toBe(30);
	});

	test("a comma before one or two last digits starts the cents", () => {
		expect(dollarInputToCents("12,50")).toBe(1250);
		expect(dollarInputToCents("12,5")).toBe(1250);
		expect(dollarInputToCents("0,50")).toBe(50);
		expect(dollarInputToCents("$1000,25")).toBe(100_025);
		expect(dollarsToCents("2,05")).toBe(205);
	});

	test("commas between groups of three digits separate thousands", () => {
		expect(dollarInputToCents("1,000")).toBe(100_000);
		expect(dollarInputToCents("12,345.6")).toBe(1_234_560);
		expect(dollarInputToCents("1,234,567.89")).toBe(123_456_789);
	});

	test("any other comma is not an amount", () => {
		for (const text of [
			"12,",
			",50",
			"0,500",
			"1,2345",
			"1234,567",
			"1,000,50",
			"1.000,50",
			"1,,000",
		]) {
			expect(dollarInputToCents(text)).toBeNull();
		}
	});

	test("no exponent, hex, sign or silent rounding", () => {
		expect(dollarInputToCents("1e2")).toBeNull();
		expect(dollarInputToCents("0x10")).toBeNull();
		expect(dollarInputToCents("-1")).toBeNull();
		expect(dollarInputToCents("12.345")).toBeNull();
		expect(dollarInputToCents(12.345)).toBeNull();
		expect(dollarInputToCents(-1)).toBeNull();
		expect(dollarInputToCents(Number.NaN)).toBeNull();
		expect(dollarInputToCents("")).toBeNull();
	});

	test("dollarsToCents stays positive-only", () => {
		expect(dollarsToCents("0")).toBeNull();
		expect(dollarsToCents("$1,000.25")).toBe(100_025);
	});
});
