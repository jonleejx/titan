// The free month of a first Titan+ subscription by card (#1566) comes once: not
// with a renewal, a second subscription, two orders at once or after a refund.
import { describe, expect, test } from "bun:test";
import { PLUS_MONTH_MS } from "@hype/db";

import { handleOrderPaid } from "./polar";
import { handleOrderRefunded } from "./polar-refund";
import {
	makeUser,
	type Oid,
	polarOrder,
	profileOf,
	setupTestDb,
} from "./test-helpers";

setupTestDb("first_month_bonus");

const IDS = { titanPlus: "prod_plus" };
/** Tolerance for "now" moving between the call and the assertion. */
const SLACK = 60_000;

const monthly = (
	userId: Oid,
	subscriptionId: string,
	billingReason = "subscription_create"
) =>
	polarOrder(userId, {
		billingReason,
		netAmount: 239,
		productId: IDS.titanPlus,
		subscription: { recurringInterval: "month", recurringIntervalCount: 1 },
		subscriptionId,
	});

/** Whole months of Titan+ from now. */
async function monthsLeft(userId: Oid): Promise<number> {
	const until = (await profileOf(userId))?.plusUntil?.getTime() ?? 0;
	const left = until - Date.now();
	const months = Math.max(0, Math.round(left / PLUS_MONTH_MS));
	expect(Math.abs(left - months * PLUS_MONTH_MS)).toBeLessThan(SLACK);
	return months;
}

describe("the free first month", () => {
	test("comes with the first payment, not with the renewal or the next subscription", async () => {
		const userId = await makeUser();
		await handleOrderPaid(monthly(userId, "sub_a"), IDS);
		expect(await monthsLeft(userId)).toBe(2);
		await handleOrderPaid(monthly(userId, "sub_a", "subscription_cycle"), IDS);
		expect(await monthsLeft(userId)).toBe(3);
		await handleOrderPaid(monthly(userId, "sub_b"), IDS);
		expect(await monthsLeft(userId)).toBe(4);
	});

	test("does not come back with a refund", async () => {
		const userId = await makeUser();
		const first = monthly(userId, "sub_c");
		await handleOrderPaid(first, IDS);
		await handleOrderRefunded({ ...first, refundedAmount: 239 });
		expect(await monthsLeft(userId)).toBe(0);
		await handleOrderPaid(monthly(userId, "sub_d"), IDS);
		expect(await monthsLeft(userId)).toBe(1);
	});

	test("comes once when two first payments arrive together", async () => {
		const userId = await makeUser();
		const one = monthly(userId, "sub_e");
		const two = monthly(userId, "sub_f");
		await Promise.allSettled([
			handleOrderPaid(one, IDS),
			handleOrderPaid(two, IDS),
		]);
		// Polar sends again what lost the race.
		await handleOrderPaid(one, IDS);
		await handleOrderPaid(two, IDS);
		expect(await monthsLeft(userId)).toBe(3);
	});
});
