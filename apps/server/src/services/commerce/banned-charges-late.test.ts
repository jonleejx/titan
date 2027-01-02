// The banned-charge backstop and Polar events that come late or again: staff
// are asked to refund or cancel only what a banned player really paid or still
// renews, and hear of a renewal that was switched on again after the ban.
import { beforeEach, describe, expect, test } from "bun:test";
import type { PolarSubscription } from "@hype/auth/lib/polar-hooks";
import {
	BanModel,
	BannedChargeModel,
	PaymentOrderModel,
	type RENEWAL_STOP_OUTCOMES,
	RenewalStopModel,
	UserModel,
} from "@hype/db";

import { withBannedChargeBackstop } from "./banned-charges";
import { createPolarFulfilment } from "./polar";
import {
	DAY,
	makeBanTarget,
	resetRenewalFixtures,
} from "./renewal-stop-testing";
import { makeUser, polarOrder, setupTestDb } from "./test-helpers";
import type { ObjectId } from "./types";

setupTestDb("banned_charges_late");

const IDS = { giftcard: "prod_gc", titanPlus: "prod_plus" };
const fulfilment = createPolarFulfilment(IDS);
const hooks = withBannedChargeBackstop(fulfilment, IDS);

type Target = Awaited<ReturnType<typeof makeBanTarget>>;

const ago = (ms: number) => new Date(Date.now() - ms);

/** A player with a profile, so that what they buy is delivered. */
async function player(): Promise<Target> {
	const target = await makeBanTarget();
	await makeUser({}, { steamId: target.steamId, userId: target.userId });
	return target;
}

/** What the sign-in check reads; a ban by staff also writes a Ban row. */
const mirrorBan = (userId: ObjectId, banExpires: Date | null = null) =>
	UserModel.updateOne({ _id: userId }, { $set: { banExpires, banned: true } });

async function ban(target: Target, createdAt: Date) {
	await BanModel.create({
		createdAt,
		permanent: true,
		reason: "Cheating",
		steamId: target.steamId,
		userId: target.userId,
	});
	await mirrorBan(target.userId);
}

const giftCard = (userId: ObjectId) =>
	polarOrder(userId, {
		product: { metadata: { credits: 5 }, name: "Gift card" },
		productId: IDS.giftcard,
	});

const settledAt = (order: { id: string }, fulfilledAt: Date) =>
	PaymentOrderModel.updateOne(
		{ polarOrderId: order.id },
		{ $set: { fulfilledAt } }
	);

const keysOf = async (userId: ObjectId) =>
	(await BannedChargeModel.find({ userId }).lean()).map((row) => row.key);

beforeEach(async () => {
	await resetRenewalFixtures();
	await Promise.all([
		BannedChargeModel.deleteMany({}),
		PaymentOrderModel.deleteMany({}),
	]);
});

describe("order.paid sent again", () => {
	test("an order paid before the ban is not one to refund", async () => {
		const target = await player();
		const order = giftCard(target.userId);
		await hooks.orderPaid(order);
		await settledAt(order, ago(DAY));
		await ban(target, ago(DAY / 2));
		await hooks.orderPaid(order);
		expect(await keysOf(target.userId)).toEqual([]);
	});

	test("an order that was refunded already is not one to refund", async () => {
		const target = await player();
		await ban(target, ago(DAY));
		const order = giftCard(target.userId);
		await hooks.orderRefunded({
			...order,
			refundedAmount: order.totalAmount,
		});
		await hooks.orderPaid(order);
		expect(await keysOf(target.userId)).toEqual([]);
	});

	test("one paid during the ban is flagged, also when the first try stopped before the check", async () => {
		const target = await player();
		await ban(target, ago(DAY));
		const order = giftCard(target.userId);
		await fulfilment.orderPaid(order);
		expect(await keysOf(target.userId)).toEqual([]);
		await hooks.orderPaid(order);
		expect(await keysOf(target.userId)).toEqual([`order:${order.id}`]);
	});

	test("a ban without a start on record flags the order, as before", async () => {
		const target = await player();
		const order = giftCard(target.userId);
		await hooks.orderPaid(order);
		await settledAt(order, ago(DAY));
		await mirrorBan(target.userId);
		await hooks.orderPaid(order);
		expect(await keysOf(target.userId)).toEqual([`order:${order.id}`]);
	});
});

describe("subscription events", () => {
	const periodEnd = new Date(Date.now() + 20 * DAY);

	const subscription = (
		userId: ObjectId,
		fields: Partial<PolarSubscription> = {}
	): PolarSubscription => ({
		cancelAtPeriodEnd: false,
		createdAt: ago(10 * DAY),
		currentPeriodEnd: periodEnd,
		currentPeriodStart: ago(10 * DAY),
		customer: { externalId: String(userId) },
		id: `sub_${String(userId)}`,
		modifiedAt: ago(10 * DAY),
		productId: IDS.titanPlus,
		status: "active",
		...fields,
	});

	/** The stop the ban asked for, as the job left it. */
	const stopped = (
		userId: ObjectId,
		outcome: (typeof RENEWAL_STOP_OUTCOMES)[number] = "set_to_end"
	) =>
		RenewalStopModel.create({
			doneAt: ago(DAY),
			nextAttemptAt: ago(DAY),
			reason: "ban",
			requestedAt: ago(DAY),
			status: "done",
			subscriptions: [
				{
					currentPeriodEnd: periodEnd,
					outcome,
					polarSubscriptionId: `sub_${String(userId)}`,
				},
			],
			userId,
		});

	test("an old active event of a cancelled subscription asks for nothing", async () => {
		const target = await player();
		const sub = subscription(target.userId);
		await hooks.subscriptionChanged(sub, "active");
		await hooks.subscriptionChanged(
			{ ...sub, cancelAtPeriodEnd: true, modifiedAt: ago(2 * DAY) },
			"canceled"
		);
		await ban(target, ago(DAY));
		await hooks.subscriptionChanged(sub, "active");
		expect(await keysOf(target.userId)).toEqual([]);
	});

	test("a cancellation undone after the stop is flagged, once per period", async () => {
		const target = await player();
		await ban(target, ago(2 * DAY));
		await stopped(target.userId);
		const sub = subscription(target.userId, { modifiedAt: new Date() });
		await hooks.subscriptionChanged(sub, "updated");
		await hooks.subscriptionChanged(sub, "updated");
		const key = `subscription:${sub.id}:${periodEnd.toISOString()}:again`;
		expect(await keysOf(target.userId)).toEqual([key]);
	});

	test("other updates of a banned player's subscription are not", async () => {
		const target = await player();
		await ban(target, ago(2 * DAY));
		const later = subscription(target.userId, { modifiedAt: new Date() });
		// No stop yet: the job ends it.
		await hooks.subscriptionChanged(later, "updated");
		await stopped(target.userId);
		// From before the stop, and one that still ends.
		await hooks.subscriptionChanged(
			{ ...later, modifiedAt: ago(1.5 * DAY) },
			"updated"
		);
		await hooks.subscriptionChanged(
			{ ...later, cancelAtPeriodEnd: true },
			"updated"
		);
		expect(await keysOf(target.userId)).toEqual([]);
	});

	test("a ban that ends before the period does leaves it alone", async () => {
		const target = await player();
		await mirrorBan(target.userId, new Date(Date.now() + DAY));
		await stopped(target.userId, "already_ending");
		await hooks.subscriptionChanged(
			subscription(target.userId, { modifiedAt: new Date() }),
			"updated"
		);
		expect(await keysOf(target.userId)).toEqual([]);
	});
});
