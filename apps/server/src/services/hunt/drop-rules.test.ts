// When Hunt Cards start to drop (#6859): 24 hours after staff turn it on while
// a hunt runs, at once when none does.
import { expect, test } from "bun:test";

import { dropRuleOf, dropsNow, dropsStart, utcText } from "./drop-rules";

const NOW = new Date("2027-01-02T14:00:00Z");
const LATER = new Date("2027-01-03T14:00:00Z");
const OFF = { dropSeconds: 120, drops: false, dropsFrom: null };
const ON = { dropSeconds: 90, drops: true, dropsFrom: LATER };

test("the notice comes first while a hunt runs", () => {
	expect(dropsStart(OFF, true, true, NOW)).toEqual(LATER);
	expect(dropsStart(OFF, true, false, NOW)).toEqual(NOW);
	expect(dropsStart(OFF, false, true, NOW)).toBeNull();
	// Saving something else does not start the notice again.
	expect(dropsStart(ON, true, true, LATER)).toEqual(LATER);
	expect(dropsStart(ON, false, true, NOW)).toBeNull();
});

test("the rule counts from its time on", () => {
	expect(dropRuleOf(OFF)).toBeNull();
	expect(dropRuleOf(ON)).toEqual({ from: LATER, seconds: 90 });
	expect(dropsNow(ON, NOW)).toBeNull();
	expect(dropsNow(ON, LATER)).toEqual({ from: LATER, seconds: 90 });
});

test("the time in words", () => {
	expect(utcText(LATER)).toBe("3 January at 14:00");
});
