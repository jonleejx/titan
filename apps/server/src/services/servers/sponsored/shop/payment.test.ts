// What a server at Alchemy means for its purchase (titantf/titan#672): the
// rules alone, without a database and without Alchemy.
import { describe, expect, test } from "bun:test";
import { mongoose, type ServerPurchaseRow } from "@hype/db";

import type { ShopServer } from "./alchemy";
import {
	ended,
	graceEnd,
	isGivenUp,
	isLive,
	purchaseChange,
	SERVER_NOT_FOUND,
} from "./payment";

const NOW = new Date("2027-01-15T12:00:00.000Z");
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const ago = (ms: number) => new Date(NOW.getTime() - ms);
const ahead = (ms: number) => new Date(NOW.getTime() + ms);
const ID = "0123456789abcdef01234567";

const purchase = (
	over: Partial<ServerPurchaseRow> = {}
): ServerPurchaseRow => ({
	_id: new mongoose.Types.ObjectId(),
	alchemyId: ID,
	cancelAtPeriodEnd: false,
	checkedAt: null,
	checkoutUrl: "https://pay.example/1",
	createdAt: ago(HOUR),
	endedAt: null,
	endReason: null,
	gameServerId: null,
	monthlyCents: 3499,
	name: "My server",
	paidUntil: null,
	payment: "unpaid",
	placeId: "malaysiawest",
	placeName: "Kuala Lumpur, Malaysia",
	requestKey: "key",
	setup: "waiting",
	setupAttempts: 0,
	setupMessage: "",
	setupRequestedAt: null,
	sizeId: "spark",
	sizeName: "Spark",
	steamId: "76561198000000672",
	templateId: new mongoose.Types.ObjectId(),
	updatedAt: ago(HOUR),
	userId: new mongoose.Types.ObjectId(),
	...over,
});
const paid = (over: Partial<ServerPurchaseRow> = {}) =>
	purchase({
		checkoutUrl: null,
		paidUntil: ahead(10 * DAY),
		payment: "paid",
		setup: "ready",
		...over,
	});
const server = (
	status: string,
	billing: ShopServer["billing"] = {}
): ShopServer => ({ billing, id: ID, status });

describe("a server that runs", () => {
	test("is paid, and its setup starts", () => {
		const until = ahead(30 * DAY).toISOString();
		const row = purchase({ payment: "opening" });
		const change = purchaseChange(
			row,
			server("queued", { currentPeriodEnd: until }),
			NOW
		);
		expect(change).toMatchObject({
			checkoutUrl: null,
			paidUntil: new Date(until),
			payment: "paid",
			setup: "machine",
			setupRequestedAt: NOW,
		});
	});

	test("keeps a setup that is done, and learns a renewal that stops", () => {
		const change = purchaseChange(
			paid(),
			server("hibernated", { cancelAtPeriodEnd: true }),
			NOW
		);
		expect(change).toMatchObject({
			cancelAtPeriodEnd: true,
			paidUntil: ahead(10 * DAY),
			payment: "paid",
		});
		expect(change).not.toHaveProperty("setup");
	});

	test("opens an ended purchase again and sets it up again", () => {
		const row = purchase({
			endedAt: ago(HOUR),
			endReason: "unpaid",
			payment: "ended",
			setup: "failed",
			setupAttempts: 4,
			setupMessage: "It stopped.",
		});
		expect(purchaseChange(row, server("active"), NOW)).toMatchObject({
			endedAt: null,
			endReason: null,
			payment: "paid",
			setup: "machine",
			setupAttempts: 0,
			setupMessage: "",
		});
	});
});

describe("a server Alchemy stopped", () => {
	test("is overdue from now on, whatever later end Alchemy names", () => {
		const change = purchaseChange(
			paid(),
			server("suspended", { currentPeriodEnd: ahead(29 * DAY).toISOString() }),
			NOW
		);
		expect(change).toMatchObject({ paidUntil: NOW, payment: "overdue" });
	});

	test("does not get three new days with every look", () => {
		const row = paid({ paidUntil: ago(2 * DAY), payment: "overdue" });
		const change = purchaseChange(row, server("suspended"), NOW);
		expect(change.paidUntil).toEqual(ago(2 * DAY));
		expect(isLive(row, NOW)).toBe(true);
		expect(isLive(row, ahead(DAY))).toBe(false);
	});

	test("is over when it was not to renew, or after 30 days", () => {
		const stops = server("suspended", {
			cancelAtPeriodEnd: true,
			currentPeriodEnd: ago(HOUR).toISOString(),
		});
		expect(purchaseChange(paid(), stops, NOW)).toMatchObject({
			endReason: "over",
			payment: "ended",
		});
		const old = paid({ paidUntil: ago(31 * DAY), payment: "overdue" });
		expect(purchaseChange(old, server("suspended"), NOW)).toMatchObject({
			endReason: "over",
			payment: "ended",
		});
	});
});

describe("a server Alchemy does not know", () => {
	test("stays paid while its time runs: the key may be wrong", () => {
		expect(purchaseChange(paid(), null, NOW)).toEqual({
			setupMessage: SERVER_NOT_FOUND,
		});
		expect(purchaseChange(paid({ setup: "failed" }), null, NOW)).toEqual({});
		const back = paid({ setupMessage: SERVER_NOT_FOUND });
		expect(purchaseChange(back, server("active"), NOW).setupMessage).toBe("");
	});

	test("is over once the paid time and three days are gone", () => {
		const row = paid({ paidUntil: ago(3 * DAY) });
		expect(graceEnd(row)).toEqual(NOW);
		expect(purchaseChange(row, null, NOW)).toMatchObject({
			endReason: "over",
			payment: "ended",
		});
	});

	test("was never made: given up after ten minutes, not before", () => {
		const row = (createdAt: Date) =>
			purchase({ alchemyId: null, createdAt, payment: "opening" });
		expect(purchaseChange(row(ago(HOUR / 12)), null, NOW)).toEqual({});
		expect(purchaseChange(row(ago(HOUR / 4)), null, NOW)).toMatchObject({
			endReason: "unpaid",
			payment: "ended",
		});
	});
});

describe("a server nobody paid for", () => {
	const unpaid = server("pending_payment");

	test("is given up after 24 hours, not before", () => {
		const young = purchase({ createdAt: ago(23 * HOUR) });
		const old = purchase({ createdAt: ago(25 * HOUR) });
		expect(isGivenUp(young, unpaid, NOW)).toBe(false);
		expect(isGivenUp(old, unpaid, NOW)).toBe(true);
	});

	test("is never one that was paid, or that is in another state", () => {
		const old = { createdAt: ago(90 * DAY) };
		expect(isGivenUp(paid(old), unpaid, NOW)).toBe(false);
		const over = paid({ ...old, payment: "ended" });
		expect(isGivenUp(over, unpaid, NOW)).toBe(false);
		for (const status of ["active", "error", "suspended", "something_new"]) {
			expect(isGivenUp(purchase(old), server(status), NOW), status).toBe(false);
		}
		expect(isGivenUp(purchase(old), null, NOW)).toBe(false);
	});
});

test("a deleted server ends its purchase, and only once", () => {
	const change = purchaseChange(paid(), server("deleting"), NOW);
	expect(change).toMatchObject({
		endedAt: NOW,
		endReason: "over",
		payment: "ended",
	});
	const over = paid({ endedAt: ago(DAY), endReason: "over", payment: "ended" });
	expect(ended(over, NOW)).toEqual({});
});

test("a status nobody knows yet changes nothing about the payment", () => {
	for (const row of [purchase(), paid()]) {
		expect(purchaseChange(row, server("something_new"), NOW)).toEqual({
			alchemyId: ID,
		});
	}
});
