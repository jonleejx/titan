import { describe, expect, test } from "bun:test";

import { frameFor } from "@/components/flair/unusual-frames";
import FRAMES from "@/components/flair/unusual-frames.json";
import { fadeAt, frameOfInk } from "../../../scripts/unusual-art/still-frame";

/** The usual frame in the middle of the look: 60 by 30 of its 180 by 90. */
const LOOK = { height: 90, width: 180 };
const USUAL = { high: 1, x: 5, y: 2 };

/** What is right for an effect that fills this box of the look. */
function framed(left: number, top: number, right: number, bottom: number) {
	const ink = new Uint8Array(LOOK.width * LOOK.height);
	for (let y = top; y < bottom; y += 1) {
		ink.fill(255, y * LOOK.width + left, y * LOOK.width + right);
	}
	return frameOfInk(ink, LOOK.width, LOOK.height, USUAL);
}

describe("the edge of an Unusual effect's picture (#2816)", () => {
	test("is clear on every side", () => {
		for (const [x, y] of [
			[0, 0.5],
			[1, 0.5],
			[0.5, 0],
			[0.5, 1],
		] as const) {
			expect(fadeAt(x, y, 1)).toBe(0);
		}
		expect(fadeAt(0.5, 0.04, 1)).toBeCloseTo(0.5, 5);
	});

	test("fades a faint glow in a round, and leaves the thing itself", () => {
		expect(fadeAt(0.5, 0.5, 0.1)).toBe(1);
		expect(fadeAt(0.1, 0.5, 0.1)).toBeCloseTo(0.352, 3);
		expect(fadeAt(0.1, 0.1, 0.1)).toBe(0);
		expect(fadeAt(0.1, 0.1, 1)).toBe(1);
	});
});

describe("the frame of an Unusual effect's picture (#2816)", () => {
	test("stays when the effect fits in it", () => {
		expect(framed(70, 32, 110, 58)).toBeNull();
		expect(framed(0, 0, 0, 0)).toBeNull();
	});

	test("grows and moves when the effect is cut off", () => {
		// 20 wide and 40 high, from the top of the look's middle third up.
		const frame = framed(80, 10, 100, 50);
		// The sides fade, so it is a little larger than the effect.
		expect(frame?.high).toBeCloseTo((40 / 30) * 1.12 * 1.05 ** 2, 5);
		expect(frame?.x).toBeCloseTo(5, 5);
		// Its middle is 15 pixels above that of the look: one frame is 30 high.
		expect(frame?.y).toBeCloseTo(3, 5);
	});

	test("shrinks when the effect is tiny in it", () => {
		const frame = framed(85, 40, 95, 50);
		expect(frame?.high).toBeCloseTo((10 / 30) * 1.12 * 1.05 ** 2, 5);
	});

	test("has the whole of a bright glow in it, not of a faint one", () => {
		// A light 10 wide in the middle of a glow 18 wide, `much` of 255 strong.
		const around = (much: number) => {
			const { height, width } = LOOK;
			const ink = Uint8Array.from({ length: width * height }, (_, i) => {
				const x = (i % width) + 0.5 - width / 2;
				const y = Math.floor(i / width) + 0.5 - height / 2;
				const far = Math.hypot(x, y);
				const glow = far < 9 ? much : 0;
				return far < 5 ? 255 : glow;
			});
			return frameOfInk(ink, width, height, USUAL)?.high ?? 0;
		};
		expect(around(30)).toBeCloseTo(around(0), 5);
		expect(around(70)).toBeGreaterThan(around(0) * 1.2);
	});

	test("is never larger than the look it is found in", () => {
		expect(framed(0, 0, 180, 90)).toEqual({ high: 3, x: 5, y: 2 });
	});

	test("is usable for every effect that has its own", () => {
		for (const id of Object.keys(FRAMES)) {
			expect(frameFor(id as "open-jar")?.high).toBeGreaterThan(0);
		}
		expect(frameFor(-1)).toBeNull();
	});
});
