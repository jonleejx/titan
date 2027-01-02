/// <reference types="bun" />

// The form goes away while a bet runs. It used to forget the coins and the
// automatic cash-out, so the next bet was another one than the player typed.
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { useState } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { BetForm, useBetTexts } from "./bet-bar";

const nothing = () => undefined;

/** Types a bet, lets a round go by without the form, and shows it again. */
function Rounds() {
	const bet = useBetTexts("scrap");
	const [step, setStep] = useState(0);
	// Setting state while rendering renders again at once, on the server too.
	if (step === 0) {
		bet.setCoinsText("42");
		bet.setAutoText("2.5");
	}
	if (step < 2) {
		setStep(step + 1);
	}
	return step === 1 ? null : (
		<BetForm
			balance={100}
			bet={bet}
			busy={false}
			flying={false}
			locked={false}
			onPlace={nothing}
			table="scrap"
		/>
	);
}

test("the next round starts with the same coins and cash-out", () => {
	const html = renderToStaticMarkup(<Rounds />);
	expect(html).toContain('value="42"');
	expect(html).toContain('value="2.5"');
});

test("the table keeps the bet, not the form that goes away", () => {
	const table = readFileSync(
		new URL("./crash-table.tsx", import.meta.url),
		"utf8"
	);
	expect(table).toContain("const bet = useBetTexts(table);");
});
