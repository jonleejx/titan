import { afterEach, describe, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { join } from "node:path";

import {
	backdropsFor,
	drawFromBag,
	HALLOWEEN_BACKDROPS,
	isHalloween,
	MENU_BACKDROPS,
	MENU_COOKIE,
	type MenuBackdrop,
	menuSrc,
	menuSrcSet,
	sentBackdrop,
	settleBackdrop,
} from "@/components/servers/lobby/menu-backdrops";

const PUBLIC = join(import.meta.dir, "../../../../public");

describe("drawFromBag", () => {
	test("shows every backdrop once before any repeats", () => {
		let bag: string[] | null = null;
		const seen: string[] = [];
		for (const _ of MENU_BACKDROPS) {
			const next = drawFromBag(bag);
			seen.push(next.pick.key);
			({ bag } = next);
		}
		expect(new Set(seen).size).toBe(MENU_BACKDROPS.length);
		expect(bag).toEqual([]);
	});

	test("refills an empty, missing or stale bag", () => {
		for (const bag of [null, [], ["gone-from-the-game"]]) {
			const next = drawFromBag(bag, () => 0);
			expect(next.bag).toHaveLength(MENU_BACKDROPS.length - 1);
		}
	});

	test("takes the next key of a kept bag", () => {
		expect(drawFromBag(["mvm", "upward"]).pick.key).toBe("mvm");
		expect(drawFromBag(["mvm", "upward"]).bag).toEqual(["upward"]);
	});

	test("never picks the one on show, from a kept bag or a new one", () => {
		const kept = drawFromBag(["mvm", "upward"], () => 0, MENU_BACKDROPS, "mvm");
		expect(kept).toMatchObject({ bag: [], pick: { key: "upward" } });
		const { pick, bag } = drawFromBag(null, () => 0, MENU_BACKDROPS, "mvm");
		expect([pick.key, ...bag]).not.toContain("mvm");
		expect(bag).toHaveLength(MENU_BACKDROPS.length - 2);
	});
});

// The picture is in the server's HTML, or it waits for the page's code (#3118).
describe("the backdrop the server sends", () => {
	const page = globalThis as { document?: unknown };
	const before = page.document;
	afterEach(() => {
		page.document = before;
	});

	/** The browser's turn: what shows, and what it leaves for the next visit. */
	const settle = (sent: MenuBackdrop) => {
		const cookies = { cookie: "" };
		page.document = cookies;
		const shown = settleBackdrop(sent, "halloween");
		const next = cookies.cookie.split(";")[0]?.split("=") ?? [];
		return { name: next[0], next: next[1], shown };
	};

	test("is the one the last visit left, else one of the set", () => {
		expect(sentBackdrop("mvm", MENU_BACKDROPS).key).toBe("mvm");
		for (const next of [undefined, "", "gone-from-the-game"]) {
			expect(sentBackdrop(next, MENU_BACKDROPS, () => 0.999)).toBe(
				MENU_BACKDROPS.at(-1) as MenuBackdrop
			);
		}
		expect(HALLOWEEN_BACKDROPS).toContain(
			sentBackdrop("mvm", HALLOWEEN_BACKDROPS)
		);
	});

	test("stays, and another one is left for the next visit", () => {
		const [sent] = HALLOWEEN_BACKDROPS as [MenuBackdrop];
		const { name, next, shown } = settle(sent);
		expect(shown).toBe(sent);
		expect(name).toBe(MENU_COOKIE);
		expect(next).not.toBe(sent.key);
		expect(sentBackdrop(next, HALLOWEEN_BACKDROPS).key).toBe(next as string);
	});

	test("gives way when the visitor is in the other season", () => {
		const [sent] = MENU_BACKDROPS as [MenuBackdrop];
		expect(HALLOWEEN_BACKDROPS).toContain(settle(sent).shown);
	});
});

describe("backdropsFor", () => {
	test("Halloween's set runs through October only", () => {
		expect(backdropsFor(new Date(2027, 8, 30, 23, 59))).toBe(MENU_BACKDROPS);
		expect(backdropsFor(new Date(2027, 9, 1))).toBe(HALLOWEEN_BACKDROPS);
		expect(backdropsFor(new Date(2027, 9, 31, 23, 59))).toBe(
			HALLOWEEN_BACKDROPS
		);
		expect(backdropsFor(new Date(2027, 10, 1))).toBe(MENU_BACKDROPS);
	});

	test("the season halloween shows it at any time, another season does not", () => {
		const may = new Date(2027, 4, 1);
		expect(backdropsFor(may, "halloween")).toBe(HALLOWEEN_BACKDROPS);
		expect(backdropsFor(may, "christmas")).toBe(MENU_BACKDROPS);
		expect(isHalloween(may, "halloween")).toBe(true);
		expect(isHalloween(may, null)).toBe(false);
	});

	test("a bag from September is refilled with Halloween's", () => {
		const next = drawFromBag(["mvm"], () => 0, HALLOWEEN_BACKDROPS);
		expect(next.pick.key.startsWith("halloween")).toBe(true);
		expect(next.bag).toHaveLength(HALLOWEEN_BACKDROPS.length - 1);
	});
});

describe("menu pictures", () => {
	test("every listed size is served in both formats", () => {
		for (const b of [...MENU_BACKDROPS, ...HALLOWEEN_BACKDROPS]) {
			for (const w of b.widths) {
				for (const ext of ["avif", "webp"]) {
					const file = join(PUBLIC, `servers/menu/${b.key}-${w}.${ext}`);
					expect(existsSync(file)).toBe(true);
				}
			}
		}
	});

	test("srcset and fallback point at the served files", () => {
		const mvm = MENU_BACKDROPS.find((b) => b.key === "mvm");
		if (!mvm) {
			throw new Error("mvm missing");
		}
		expect(menuSrcSet(mvm, "avif")).toBe(
			"/servers/menu/mvm-1280.avif 1280w, /servers/menu/mvm-1920.avif 1920w, /servers/menu/mvm-2560.avif 2560w"
		);
		expect(menuSrc(mvm)).toBe("/servers/menu/mvm-2560.webp");
	});
});
