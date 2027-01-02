// TF2 orders paid by card where the price holds the tax: Polar adds tax on top
// in some countries and takes it out of the price in others. A buyer who paid
// the whole price gets the order in both.
import { beforeEach, describe, expect, test } from "bun:test";
import {
	CheckoutIntentModel,
	ExchangeOrderModel,
	mongoose,
	PaymentOrderModel,
	StockModel,
} from "@hype/db";

import { startExchangeCheckout } from "./checkout";
import { createTf2Order } from "./exchange-tf2";
import { handleOrderPaid } from "./polar";
import { makeUser, polarOrder, setupTestDb } from "./test-helpers";

setupTestDb("polar_tax");

const IDS = { exchange: "prod_ex" };
const PRICE = 250;

/** Pays a fresh order of one key; returns what became of it. */
async function payKey(amounts: {
	netAmount: number;
	subtotalAmount?: number;
	totalAmount: number;
}) {
	const buyer = await makeUser();
	const order = await createTf2Order(buyer, "key", 1);
	await startExchangeCheckout(order, String(buyer), IDS, () => {
		const id = `co_${new mongoose.Types.ObjectId().toHexString()}`;
		return Promise.resolve({ id, url: `https://polar.test/${id}` });
	});
	const intent = await CheckoutIntentModel.findOne({ userId: buyer }).lean();
	const paid = polarOrder(buyer, {
		checkoutId: intent?.polarCheckoutId,
		productId: IDS.exchange,
		...amounts,
	});
	await handleOrderPaid(paid, IDS);
	const [row, payment] = await Promise.all([
		ExchangeOrderModel.findById(order.id).lean(),
		PaymentOrderModel.findOne({ polarOrderId: paid.id }).lean(),
	]);
	return { order: row?.status, payment: payment?.status };
}

const DELIVERED = { order: "pending", payment: "fulfilled" } as const;
const REFUSED = { order: "awaiting_payment", payment: "failed" } as const;

beforeEach(async () => {
	await StockModel.deleteMany({});
	await StockModel.create({ priceCents: PRICE, quantity: 5, type: "key" });
});

describe("a TF2 order and the tax", () => {
	test("tax inside the price: the whole price was paid", async () => {
		expect(
			await payKey({
				netAmount: 208,
				subtotalAmount: PRICE,
				totalAmount: PRICE,
			})
		).toEqual(DELIVERED);
	});

	test("tax on top of the price: the price without it counts", async () => {
		expect(
			await payKey({
				netAmount: PRICE,
				subtotalAmount: PRICE,
				totalAmount: 300,
			})
		).toEqual(DELIVERED);
		expect(
			await payKey({ netAmount: 208, subtotalAmount: 208, totalAmount: PRICE })
		).toEqual(REFUSED);
	});

	test("less than the price is refused, whatever the tax", async () => {
		expect(
			await payKey({ netAmount: 200, subtotalAmount: 240, totalAmount: 240 })
		).toEqual(REFUSED);
		expect(await payKey({ netAmount: 200, totalAmount: 240 })).toEqual(REFUSED);
	});
});
