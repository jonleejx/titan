/// <reference types="bun" />
import { describe, expect, test } from "bun:test";
import type { RewardTicketSettings } from "@hype/contracts/reward-tickets";
import { renderToStaticMarkup } from "react-dom/server";

import type { WalletCurrency } from "../exchange/types";
import { walletCard } from "./currency-wallet";

/** What is printed on one card. */
const printed = (currency: WalletCurrency, cost?: RewardTicketSettings) =>
	renderToStaticMarkup(
		walletCard(
			{ balance: 12, change24h: 0, currency, series: [10, 12] },
			30,
			cost
		).body
	);

const price = (
	redeemCost: number,
	redeemDays: number
): RewardTicketSettings => ({
	perReport: 1,
	perWorkshop: 3,
	redeemCost,
	redeemDays,
});

describe("the Reward tickets card", () => {
	test("says the price staff set, not the default one", () => {
		const html = printed("tickets", price(20, 7));
		expect(html).toContain("20 tickets = 7 days of Titan+");
		expect(html).not.toContain("10 tickets");
	});

	test("one ticket and one day are singular", () => {
		expect(printed("tickets", price(1, 1))).toContain(
			"1 ticket = 1 day of Titan+"
		);
	});

	test("names no price before it is known", () => {
		expect(printed("tickets")).not.toContain("of Titan+");
	});
});

test("lucky coins reset with the lottery draw, Sunday 00:00 UTC", () => {
	const html = printed("luckycoins");
	expect(html).toContain("Resets Sunday 00:00 UTC");
	expect(html).not.toContain("Saturday");
});
