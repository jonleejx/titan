import { describe, expect, test } from "bun:test";
import type { ServerPurchase } from "@hype/contracts/sponsored-server-shop";

import { canChangeRenewal, renewalText, stopText } from "./renewal-model";

const PAYMENTS: ServerPurchase["payment"][] = [
	"opening",
	"unpaid",
	"paid",
	"overdue",
	"ended",
];

const of = (payment: ServerPurchase["payment"], cancelAtPeriodEnd = false) => ({
	cancelAtPeriodEnd,
	payment,
});

describe("canChangeRenewal", () => {
	test("only a server somebody pays for", () => {
		const open = PAYMENTS.filter((payment) => canChangeRenewal(of(payment)));
		expect(open).toEqual(["paid", "overdue"]);
	});
});

describe("renewalText", () => {
	test("says whether a paid server renews or ends", () => {
		expect(renewalText(of("paid"))).toContain("Renews");
		expect(renewalText(of("paid", true))).toContain("Ends");
	});

	test("never promises a renewal for one that is over or not paid", () => {
		for (const payment of ["ended", "opening", "overdue", "unpaid"] as const) {
			expect(renewalText(of(payment))).not.toContain("Renews");
		}
	});
});

describe("stopText", () => {
	test("does not say that a stopped server goes on running", () => {
		expect(stopText(of("paid"))).toContain("runs until the paid time is over");
		expect(stopText(of("overdue"))).not.toContain("runs until");
	});
});
