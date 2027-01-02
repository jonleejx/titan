import { describe, expect, test } from "bun:test";
import {
	PURCHASE_PAYMENTS,
	PURCHASE_SETUP_STATES,
	type ServerPurchase,
} from "@hype/contracts/sponsored-server-shop";

import {
	isStillOrder,
	isToPay,
	purchaseHref,
	purchaseState,
	setupSteps,
} from "./purchase-model";

const of = (
	more: Partial<ServerPurchase> = {}
): Parameters<typeof purchaseState>[0] => ({
	cancelAtPeriodEnd: false,
	endReason: null,
	payment: "paid",
	setup: "ready",
	...more,
});

describe("purchaseState", () => {
	test("says it runs only once it is paid and ready", () => {
		const running: string[] = [];
		for (const payment of PURCHASE_PAYMENTS) {
			for (const setup of PURCHASE_SETUP_STATES) {
				if (purchaseState(of({ payment, setup })).tone === "good") {
					running.push(`${payment} ${setup}`);
				}
			}
		}
		expect(running).toEqual(["paid ready"]);
	});

	test("tells a failed payment from a stopped setup", () => {
		const overdue = of({ payment: "overdue" });
		expect(purchaseState(overdue).label).toBe("Payment failed");
		expect(purchaseState(of({ setup: "failed" })).label).toBe("Setup stopped");
	});

	test("one nobody paid did not run, so it did not end", () => {
		const unpaid = of({ endReason: "unpaid", payment: "ended" });
		expect(purchaseState(unpaid).label).toBe("Not paid");
		const over = of({ endReason: "over", payment: "ended" });
		expect(purchaseState(over).label).toBe("Ended");
	});

	test("one that will not renew says so", () => {
		const ending = of({ cancelAtPeriodEnd: true });
		expect(purchaseState(ending).label).toBe("Not renewing");
	});
});

describe("isToPay", () => {
	test("before the first payment only", () => {
		const toPay = PURCHASE_PAYMENTS.filter((payment) => isToPay({ payment }));
		expect(toPay).toEqual(["opening", "unpaid"]);
	});
});

describe("isStillOrder", () => {
	test("leaves the list once it runs, and once it is over", () => {
		expect(isStillOrder(of())).toBe(false);
		const ended = of({ payment: "ended", setup: "waiting" });
		expect(isStillOrder(ended)).toBe(false);
	});

	test("stays while it is set up, or when something is wrong", () => {
		expect(isStillOrder(of({ setup: "installing" }))).toBe(true);
		expect(isStillOrder(of({ setup: "failed" }))).toBe(true);
		expect(isStillOrder(of({ payment: "overdue" }))).toBe(true);
	});
});

describe("setupSteps", () => {
	const states = (setup: ServerPurchase["setup"]) =>
		setupSteps(setup).map((step) => step.state);

	test("one step runs, the ones before it are done", () => {
		expect(states("waiting")).toEqual(["now", "next", "next", "next"]);
		expect(states("machine")).toEqual(["now", "next", "next", "next"]);
		expect(states("starting")).toEqual(["done", "done", "now", "next"]);
	});

	test("all are done when it is ready", () => {
		expect(states("ready")).toEqual(["done", "done", "done", "done"]);
	});
});

test("purchaseHref is the page of the purchase", () => {
	expect(String(purchaseHref("abc"))).toBe("/servers/sponsored/purchases/abc");
});
