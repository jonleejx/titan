/// <reference types="bun" />
// Gems by card (#501): the pack, its price and that it is for spending only are
// on the card before anything is paid. No card without a pack or under 18.
import { expect, test } from "bun:test";

import { renderWithSwitches } from "@/lib/testing/render-with-switches";
import type { Me } from "@/lib/types";

import { GemPackCard } from "./gem-pack-card";

const PACK = { amountCents: 499, currency: "USD", gems: 500 };
const player = (bracket: string) =>
	({ age: { bracket }, user: { id: "u1" } }) as unknown as Me;
const card = (pack: typeof PACK | null, bracket = "18plus") =>
	renderWithSwitches(<GemPackCard pack={pack} />, null, player(bracket));

test("names the gems, the price and the rules before the payment", () => {
	const html = card(PACK);
	expect(html).toContain("500 gems");
	expect(html).toContain("$4.99");
	expect(html).toContain("not for withdrawing TF2");
	expect(html).toContain("You must be 18 or older");
	expect(html).toContain("Buy with card");
});

test("is not there without a pack, or for a player under 18", () => {
	expect(card(null)).toBe("");
	expect(card(PACK, "under18")).toBe("");
});
