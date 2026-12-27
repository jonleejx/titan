// A partial card refund that comes before its payment was handled (#3661).
import { beforeAll, expect, test } from "bun:test";
import {
	CouponModel,
	NotificationModel,
	PaymentOrderModel,
	UserModel,
} from "@hype/db";

import { handleOrderPaid } from "./polar";
import { handleOrderRefunded } from "./polar-refund";
import { makeUser, polarOrder, setupTestDb } from "./test-helpers";

setupTestDb("polar_refund_early");

const IDS = {
	exchange: "prod_ex",
	expPack: "prod_exp",
	giftcard: "prod_gc",
	titanPlus: "prod_plus",
};

beforeAll(async () => {
	await UserModel.create({
		email: "staff-early@test.invalid",
		name: "staff",
		role: "admin",
	});
});

const alertsOf = (polarOrderId: string) =>
	NotificationModel.find({
		"payload.polarOrderId": polarOrderId,
		type: "commerce.refund.review",
	}).lean();

test("staff hear of a partial refund that comes before the payment, and the payment still counts", async () => {
	const u = await makeUser();
	const order = polarOrder(u, { netAmount: 1000, productId: "prod_gc" });
	await handleOrderRefunded({ ...order, refundedAmount: 300 });
	const alerts = await alertsOf(order.id);
	expect(alerts).toHaveLength(1);
	expect(alerts[0]?.message).toContain("$3.00 of $10.00");
	expect(alerts[0]?.payload).toMatchObject({
		href: `/admin/users/${u}/economy`,
	});

	// Nothing was recorded that could stop the late payment.
	await handleOrderPaid(order, IDS);
	const payment = await PaymentOrderModel.findOne({
		polarOrderId: order.id,
	}).lean();
	expect(payment?.status).toBe("fulfilled");
	expect(await CouponModel.countDocuments({ purchasedById: u })).toBe(1);
});

test("a partial refund that comes after the full one alerts nobody", async () => {
	const u = await makeUser();
	const order = polarOrder(u, { netAmount: 1000, productId: "prod_gc" });
	await handleOrderPaid(order, IDS);
	await handleOrderRefunded({ ...order, refundedAmount: 1000 });
	const before = (await alertsOf(order.id)).length;
	await handleOrderRefunded({ ...order, refundedAmount: 300 });
	expect(await alertsOf(order.id)).toHaveLength(before);
});
