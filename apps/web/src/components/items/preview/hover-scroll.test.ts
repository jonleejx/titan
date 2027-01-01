/// <reference types="bun" />

// #1459: while a page of items scrolled under a mouse that lay still, the card
// jumped from tile to tile and the page stood still for it each time.

import { afterEach, describe, expect, test } from "bun:test";

import { STILL_MS, waitsForScroll, watchScroll } from "./hover-scroll";

const HOVER = "trigger-hover";

/** A tile that counts how often the mouse arrives on it. */
function tile(hovered: boolean) {
	const target = Object.assign(new EventTarget(), { matches: () => hovered });
	let arrived = 0;
	target.addEventListener("mouseenter", () => {
		arrived += 1;
	});
	return { arrived: () => arrived, el: target as unknown as Element };
}

/** A page, or a list in it, that holds these tiles. */
const holding = (...tiles: Element[]) =>
	Object.assign(new EventTarget(), {
		contains: (el: Element) => tiles.includes(el),
	});

const scroll = (page: EventTarget) => page.dispatchEvent(new Event("scroll"));
const stillAgain = () =>
	new Promise((resolve) => setTimeout(resolve, STILL_MS + 60));

let stop: () => void = () => undefined;
afterEach(() => stop());

describe("a tile that scrolls under the mouse", () => {
	test("opens at once on a page that stands still", () => {
		const { el } = tile(true);
		stop = watchScroll(holding(el));
		expect(waitsForScroll(true, HOVER, el)).toBe(false);
	});

	test("waits for the end of the scroll, then the mouse arrives again", async () => {
		const { arrived, el } = tile(true);
		const page = holding(el);
		stop = watchScroll(page);
		scroll(page);
		expect(waitsForScroll(true, HOVER, el)).toBe(true);
		expect(arrived()).toBe(0);
		await stillAgain();
		expect(arrived()).toBe(1);
		expect(waitsForScroll(true, HOVER, el)).toBe(false);
	});

	test("is left alone when the mouse is no longer on it", async () => {
		const { arrived, el } = tile(false);
		const page = holding(el);
		stop = watchScroll(page);
		scroll(page);
		expect(waitsForScroll(true, HOVER, el)).toBe(true);
		await stillAgain();
		expect(arrived()).toBe(0);
	});

	test("never holds up the keyboard, a finger or a close", () => {
		const { el } = tile(true);
		const page = holding(el);
		stop = watchScroll(page);
		scroll(page);
		expect(waitsForScroll(true, "trigger-focus", el)).toBe(false);
		expect(waitsForScroll(true, "imperative-action", el)).toBe(false);
		expect(waitsForScroll(false, HOVER, el)).toBe(false);
	});

	test("does not wait for a list that scrolls elsewhere", () => {
		const { el } = tile(true);
		const chat = holding();
		stop = watchScroll(chat);
		scroll(chat);
		expect(waitsForScroll(true, HOVER, el)).toBe(false);
	});
});
