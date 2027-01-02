// Gems by card from the Bank to the wallet and back (#501), on Polar's sandbox
// with test cards. Runs next to ./polar.spec.ts, by hand only:
// .github/workflows/polar-sandbox.yml.
import { randomUUID } from "node:crypto";

import { ADULT_REQUIRED_CODE } from "@hype/contracts/age";
import { expect, type Page, test } from "@playwright/test";

import { BASE_URL } from "../env";
import {
	DONATION,
	expectAnswered,
	inDatabase,
	newPlayer,
	openCheckout,
	type Payment,
	payByCard,
	polar,
	redeliver,
	SOON,
	shoot,
} from "./kit";

const BANK = "/bank/exchange";
const BUY = "Buy with card";
/** The pack of scripts/ci/polar-sandbox.ts. */
const PACK = { amountCents: 499, currency: "USD", gems: 500 } as const;
/** A one-time product has another button than a subscription. */
const PAY = "Pay now";

test.describe.configure({ mode: "parallel" });
test.setTimeout(10 * 60_000);

interface Wallet {
	gems: number;
	/** Every ledger line of gems bought by card, oldest first. */
	lines: { delta: number; reason: string }[];
	payments: Payment[];
	receipts: number;
	withdrawable: number;
}

const READ_WALLET = `
	const userId = user._id;
	const [profile, lines, payments, receipts] = await Promise.all([
		db.ProfileModel.findOne({ userId }).lean(),
		db.LedgerEntryModel.find({ reason: /^exchange\\.card-/, userId })
			.sort({ _id: 1 })
			.lean(),
		db.PaymentOrderModel.find({ slug: "gem-pack", userId }).lean(),
		db.EmailOutboxModel.countDocuments({ kind: "receipt", userId }),
	]);
	say({
		gems: profile.gems ?? 0,
		lines: lines.map(({ delta, reason }) => ({ delta, reason })),
		payments,
		receipts,
		withdrawable: profile.gemsWithdrawable ?? 0,
	});
`;
const walletOf = (key: string) => inDatabase<Wallet>(key, READ_WALLET);

/** The API has read the pack from Polar, so the page can show it. */
const expectPack = (page: Page) =>
	expect
		.poll(async () => {
			const res = await page.request.get("/api/commerce/meta");
			return ((await res.json()) as { gemPack?: unknown }).gemPack;
		}, SOON)
		.toEqual(PACK);

test("a player under 18 is not offered gems by card", async ({ browser }) => {
	const { page } = await newPlayer(browser, "u15", "under18");
	await expectPack(page);
	const res = await page.request.post("/api/commerce/checkout", {
		data: { recipientId: null, slug: "gem-pack" },
		headers: { "idempotency-key": randomUUID(), origin: BASE_URL },
	});
	expect(res.status()).toBe(403);
	const { error } = (await res.json()) as { error: { code: string } };
	expect(error.code).toBe(ADULT_REQUIRED_CODE);

	await page.goto(BANK);
	await expect(page.locator('[data-swap-side="pay"]')).toBeVisible();
	await expect(page.getByRole("button", { name: BUY })).toHaveCount(0);
	expect(walletOf("u15").payments).toHaveLength(0);
});

test("a gem pack: pay, wallet, the same webhook twice, refund", async ({
	browser,
}) => {
	const player = await newPlayer(browser, "u16");
	const { page } = player;
	const before = walletOf("u16");
	expect(before).toMatchObject({ lines: [], payments: [] });

	await expectPack(page);
	await page.goto(BANK);
	// What it costs and that it can not be withdrawn, before anything is paid.
	const price = page.getByText("for $4.99");
	await expect(price).toContainText("500 gems");
	await expect(page.getByText("not for withdrawing TF2 items")).toBeVisible();
	await price.scrollIntoViewIfNeeded();
	await shoot(page, "07-gems-card");

	await openCheckout(player, BANK, BUY);
	const body = page.locator("body");
	await expect(body).toContainText("500 gems");
	expect(await body.innerText()).not.toMatch(DONATION);
	await payByCard(player, "SG", PAY);
	await expect(
		page.getByRole("heading", { name: "Payment received" })
	).toBeVisible({ timeout: SOON.timeout });
	await shoot(page, "08-gems-paid");

	const paid = walletOf("u16");
	expect(paid).toMatchObject({
		gems: before.gems + PACK.gems,
		lines: [{ delta: PACK.gems, reason: "exchange.card-gems" }],
		payments: [{ billingReason: "purchase", status: "fulfilled" }],
		withdrawable: before.withdrawable,
	});
	const [payment] = paid.payments;
	if (!payment) {
		throw new Error("the gem pack has no payment");
	}
	const order = payment.polarOrderId;
	await expect
		.poll(() => walletOf("u16").receipts, SOON)
		.toBe(before.receipts + 1);

	// The wallet the player sees.
	const bank = await page.request.get("/api/commerce/exchange");
	expect(await bank.json()).toMatchObject({
		wallets: {
			gems: before.gems + PACK.gems,
			gemsWithdrawable: before.withdrawable,
		},
	});

	await redeliver("order.paid", order);
	expect(walletOf("u16")).toMatchObject({
		gems: paid.gems,
		lines: paid.lines,
		receipts: before.receipts + 1,
	});

	const row = page
		.getByRole("row")
		.filter({ hasText: "500 gems" })
		.filter({ hasText: `$${(payment.amountCents / 100).toFixed(2)}` });
	await page.goto("/billing");
	await expect(row).toContainText("Delivered");
	await expect(page.getByText("bought any gems yet")).toHaveCount(0);
	// Paid once: there is nothing to cancel, only the receipt.
	await expect(
		page.getByRole("button", { name: "Card receipts" })
	).toBeVisible();

	const { net_amount } = await polar<{ net_amount: number }>(
		"GET",
		`/orders/${order}`
	);
	await polar("POST", "/refunds/", {
		amount: net_amount,
		order_id: order,
		reason: "customer_request",
	});
	await expect
		.poll(() => walletOf("u16").payments[0]?.status, SOON)
		.toBe("refunded");
	await redeliver("order.refunded", order);
	expect(walletOf("u16")).toMatchObject({
		gems: before.gems,
		lines: [
			{ delta: PACK.gems, reason: "exchange.card-gems" },
			{ delta: -PACK.gems, reason: "exchange.card-refunded" },
		],
		withdrawable: before.withdrawable,
	});
	await page.goto("/billing");
	await expect(row).toContainText("Refunded");
	await shoot(page, "09-gems-refunded");
	await expectAnswered(["order.paid", "order.refunded"], order);
});
