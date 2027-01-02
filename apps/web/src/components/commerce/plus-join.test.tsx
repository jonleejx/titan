/// <reference types="bun" />
// The card tab of /plus (#1566): price, renewal and how to cancel stand there
// before the payment, as a subscription and never as a donation. Paying by card
// is 18+, and who already pays is sent to Billing.
import { describe, expect, test } from "bun:test";

import { renderWithSwitches } from "@/lib/testing/render-with-switches";
import type { Me } from "@/lib/types";

import { SubscribeCard } from "./plus-join";

const TAGS = /<[^>]+>/g;
const DONATION = /\bdonat|\bsupporter/i;
const PLAN = {
	amountCents: 239,
	currency: "USD",
	interval: "month",
	intervalCount: 1,
};
const player = (bracket: string) =>
	({ age: { bracket }, user: { id: "u1" } }) as unknown as Me;

const card = (
	state: { paymentFailed?: boolean; renewing?: boolean } = {},
	bracket = "18plus"
) =>
	renderWithSwitches(
		<SubscribeCard
			available
			paymentFailed={state.paymentFailed ?? false}
			plan={PLAN}
			renewing={state.renewing ?? false}
			tradeUrl={null}
		/>,
		null,
		player(bracket)
	);
const words = (html: string) => html.replace(TAGS, " ");
const button = (html: string) => html.includes("Subscribe with card</button>");

describe("Titan+ by card, before the payment", () => {
	test("names the price, that it renews and how to cancel", () => {
		const html = card();
		const text = words(html);
		expect(text).toContain("$2.39 per month");
		expect(text).toContain("renews every month until you cancel");
		expect(text).toContain("Cancel any time in Billing");
		expect(text).not.toMatch(DONATION);
		expect(button(html)).toBe(true);
	});

	test("under 18 there is no button to pay by card", () => {
		const html = card({}, "under18");
		expect(words(html)).toContain("aged 18 and older");
		expect(button(html)).toBe(false);
	});

	test("who pays by card already gets Billing, not a second subscription", () => {
		for (const state of [{ renewing: true }, { paymentFailed: true }]) {
			const html = card(state);
			expect(html).toContain('href="/billing"');
			expect(button(html)).toBe(false);
		}
	});
});
