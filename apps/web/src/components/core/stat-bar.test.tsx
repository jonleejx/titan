/// <reference types="bun" />
// The one bar drawing (#6861): its end is the maximum, whatever it is given.
import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

import { StatBar } from "./stat-bar";

const FILL = /style="width:([\d.]+)%"/;
const LINE = /style="left:([\d.]+)%"/;

const fillOf = (value: number) =>
	Number(
		renderToStaticMarkup(<StatBar max={40} value={value} />).match(FILL)?.[1]
	);

test("is empty at the lowest, full at the highest and never past it", () => {
	expect(fillOf(-5)).toBe(0);
	expect(fillOf(0)).toBe(0);
	expect(fillOf(10)).toBe(25);
	expect(fillOf(40)).toBe(100);
	expect(fillOf(90)).toBe(100);
});

test("has a line only when there is something to compare with", () => {
	expect(renderToStaticMarkup(<StatBar max={40} value={10} />)).not.toMatch(
		LINE
	);
	expect(
		renderToStaticMarkup(<StatBar mark={20} max={40} value={10} />).match(
			LINE
		)?.[1]
	).toBe("50");
});
