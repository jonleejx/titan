import { afterEach, beforeEach, describe, expect, test } from "bun:test";

import {
	firstNew,
	keepFocusAfterQuestion,
	keepFocusNear,
	nearestStop,
} from "./focus-near";

const STOPS = ["search", "map", "mode", "clear", "first row"];
const without =
	(...gone: string[]) =>
	(stop: string) =>
		!gone.includes(stop);

describe("where the focus goes when the pressed button is gone", () => {
	test("a filter's cross: the filter before it", () => {
		expect(nearestStop(STOPS, 2, without("mode"))).toBe("map");
	});

	test("Clear filters: past the crosses that went with it", () => {
		expect(nearestStop(STOPS, 3, without("map", "mode", "clear"))).toBe(
			"search"
		);
	});

	test("nothing before it: the next one", () => {
		expect(nearestStop(STOPS, 0, without("search"))).toBe("map");
	});

	test("a button that is only disabled: the next one first", () => {
		expect(nearestStop(STOPS, 3, without("clear"), true)).toBe("first row");
	});

	test("nothing left: nowhere", () => {
		expect(nearestStop(STOPS, 1, () => false)).toBeUndefined();
	});
});

describe("where the focus goes when a list grows and its button is gone", () => {
	const known = new Set(["search", "card 1", "card 2", "more", "footer"]);
	const before = new Set(["search", "card 1", "card 2"]);
	const any = () => true;

	test("the first new card, not the ones already read", () => {
		const now = ["search", "card 1", "card 2", "card 3", "card 4", "footer"];
		expect(firstNew(now, before, known, any)).toBe("card 3");
	});

	test("nothing new yet, while the list loads: nowhere", () => {
		const now = ["search", "card 1", "card 2", "footer"];
		expect(firstNew(now, before, known, any)).toBeUndefined();
	});

	test("something new above the list does not count", () => {
		const now = ["notice", "search", "card 1", "card 2", "footer"];
		expect(firstNew(now, before, known, any)).toBeUndefined();
	});
});

describe("the place of the keyboard, on a page", () => {
	/** As much of an element as the watch asks about. */
	class Stop {
		isConnected = true;
		tabIndex = 0;
		parent: Stop | null = null;
		stops: Stop[] = [];
		readonly says: string;
		constructor(says: string) {
			this.says = says;
		}
		closest(selector: string): Stop | null {
			return selector.includes(this.says)
				? this
				: (this.parent?.closest(selector) ?? null);
		}
		focus() {
			page.activeElement = this;
		}
		getClientRects() {
			return [{}];
		}
		matches(selector: string) {
			return selector === ":focus-visible" && byKeyboard;
		}
		querySelectorAll() {
			return this.stops.filter((stop) => stop.isConnected);
		}
	}

	const body = new Stop("body");
	const page = { activeElement: body, body };
	const real = {
		document: globalThis.document,
		requestAnimationFrame: globalThis.requestAnimationFrame,
	};
	let byKeyboard = true;
	let frames: (() => void)[] = [];
	const nextFrame = () => {
		const now = frames;
		frames = [];
		for (const run of now) {
			run();
		}
	};
	const asElement = (stop: Stop) => stop as unknown as HTMLElement;

	/** Two rows with a button each, and the question the second one asks. */
	const rows = () => {
		const main = new Stop("main");
		const first = new Stop("first");
		const second = new Stop("second");
		main.stops = [first, second];
		first.parent = main;
		second.parent = main;
		const question = new Stop("alertdialog");
		const yes = new Stop("yes");
		yes.parent = question;
		return { first, question, second, yes };
	};

	beforeEach(() => {
		byKeyboard = true;
		frames = [];
		page.activeElement = body;
		Object.assign(globalThis, {
			document: page,
			requestAnimationFrame: (run: () => void) => frames.push(run),
		});
	});
	afterEach(() => {
		Object.assign(globalThis, real);
	});

	test("a pressed button that goes away: the one before it", () => {
		const { first, second } = rows();
		second.focus();
		keepFocusNear({ currentTarget: asElement(second), detail: 0 });
		nextFrame();
		expect(page.activeElement).toBe(second);
		second.isConnected = false;
		page.activeElement = body;
		nextFrame();
		expect(page.activeElement).toBe(first);
	});

	test("one that asked first goes away after the answer", () => {
		const { first, question, second, yes } = rows();
		yes.focus();
		keepFocusAfterQuestion(asElement(second));
		nextFrame();
		// The question closes and gives the focus back.
		question.isConnected = false;
		second.focus();
		nextFrame();
		nextFrame();
		expect(page.activeElement).toBe(second);
		second.isConnected = false;
		page.activeElement = body;
		nextFrame();
		expect(page.activeElement).toBe(first);
	});

	test("it is gone before the question has closed", () => {
		const { first, question, second, yes } = rows();
		yes.focus();
		keepFocusAfterQuestion(asElement(second));
		second.isConnected = false;
		nextFrame();
		question.isConnected = false;
		page.activeElement = body;
		nextFrame();
		nextFrame();
		expect(page.activeElement).toBe(first);
	});

	test("an answer with the mouse moves nothing", () => {
		const { second, yes } = rows();
		byKeyboard = false;
		yes.focus();
		keepFocusAfterQuestion(asElement(second));
		expect(frames).toEqual([]);
	});
});
