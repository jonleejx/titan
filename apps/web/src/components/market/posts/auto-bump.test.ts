/// <reference types="bun" />
// When a listing can be bumped again is a time of the server: right on a PC
// whose clock is not.
import { afterEach, expect, test } from "bun:test";

import { learnServerClock } from "@/lib/server-clock";

import { minutesUntil } from "./auto-bump";

const MINUTE = 60_000;

/** The server's clock is `ms` ahead of this PC's. */
const serverAheadBy = (ms: number) =>
	learnServerClock(
		new Headers({ date: new Date(Date.now() + ms).toUTCString() }),
		true
	);
const inMs = (ms: number) => new Date(Date.now() + ms).toISOString();

afterEach(() => serverAheadBy(0));

test("the wait is in whole minutes and never below zero", () => {
	expect(minutesUntil(inMs(29.5 * MINUTE))).toBe(30);
	expect(minutesUntil(inMs(-5 * MINUTE))).toBe(0);
});

test("a PC that is 10 minutes slow can bump as soon as the server lets it", () => {
	serverAheadBy(10 * MINUTE);
	expect(minutesUntil(inMs(5 * MINUTE))).toBe(0);
	expect(minutesUntil(inMs(39.5 * MINUTE))).toBe(30);
});

test("a PC that is 10 minutes fast still waits for the server", () => {
	serverAheadBy(-10 * MINUTE);
	expect(minutesUntil(inMs(-5.5 * MINUTE))).toBe(5);
});
