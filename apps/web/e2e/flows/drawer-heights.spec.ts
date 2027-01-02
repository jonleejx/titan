// Drawers on a phone have two heights (#6965): half the screen and nearly all
// of it. A finger moves them, and the other moves of a finger on a phone: a
// hold for a menu, a swipe to the next tab, a pull to load again.
import {
	type Browser,
	type BrowserContext,
	expect,
	type Locator,
	type Page,
	test,
} from "@playwright/test";

import { ROLE_USERS } from "../env";
import { forceTheme } from "../fixtures";
import { clearRewards, openSession, runId, writePost } from "./helpers";
import { giveWeapons, MINIGUN, MODELS } from "./kept-weapons";

const PHONE = { height: 844, width: 390 };
const HALF = PHONE.height / 2;
const HANDLE = ".drawer-grip, [data-sheet-drag]";
/** Longer than every hold of the site. */
const HOLD_MS = 700;
/** What is left of the screen over the test's keyboard. */
const OVER_KEYBOARD = 500;

test.beforeAll(() => {
	giveWeapons(ROLE_USERS.user);
});

interface Spot {
	x: number;
	y: number;
}

/** One finger, as the browser gets it from a phone. */
async function fingerOf(context: BrowserContext, page: Page) {
	const cdp = await context.newCDPSession(page);
	const send = (
		type: "touchEnd" | "touchMove" | "touchStart",
		at: Spot[] = []
	) => cdp.send("Input.dispatchTouchEvent", { touchPoints: at, type });
	return {
		hold: async (at: Spot) => {
			await send("touchStart", [at]);
			await page.waitForTimeout(HOLD_MS);
			await send("touchEnd");
		},
		/** Up or down by `y`, and stops before it lets go: no flick. */
		move: async (at: Spot, { y }: Pick<Spot, "y">) => {
			const steps = 12;
			await send("touchStart", [at]);
			for (let i = 1; i <= steps; i += 1) {
				const part = i / steps;
				await send("touchMove", [{ x: at.x, y: at.y + y * part }]);
				await page.waitForTimeout(16);
			}
			await page.waitForTimeout(150);
			await send("touchEnd");
		},
		/** Quickly sideways, as to the next tab. */
		swipe: async (at: Spot, x: number) => {
			await send("touchStart", [at]);
			for (const part of [0.4, 0.7, 1]) {
				await send("touchMove", [{ x: at.x + x * part, y: at.y }]);
			}
			await send("touchEnd");
		},
	};
}

async function openPhone(browser: Browser) {
	const session = await openSession(browser, "user", { touch: true });
	await session.page.setViewportSize(PHONE);
	await clearRewards(session.api);
	return {
		...session,
		finger: await fingerOf(session.context, session.page),
	};
}

/** Its box once it has stopped moving. */
async function atRest(drawer: Locator) {
	let last = "";
	let box = await drawer.boundingBox();
	await expect(async () => {
		const before = last;
		box = await drawer.boundingBox();
		last = `${box?.y} ${box?.height}`;
		expect(box).not.toBeNull();
		expect(last).toBe(before);
	}).toPass({ intervals: [200], timeout: 15_000 });
	if (!box) {
		throw new Error("the drawer is not on the screen");
	}
	return box;
}

const heightOf = async (drawer: Locator) => (await atRest(drawer)).height;
const handleOf = async (drawer: Locator): Promise<Spot> => {
	const box = await drawer.locator(HANDLE).first().boundingBox();
	return { x: (box?.x ?? 0) + (box?.width ?? 0) / 2, y: (box?.y ?? 0) + 8 };
};

test("the item window: up to nearly the whole screen, down to half, shut", async ({
	browser,
}, info) => {
	test.setTimeout(150_000);
	const { context, finger, page } = await openPhone(browser);
	await page.route(MODELS, (route) => route.fulfill({ status: 404 }));
	const card = page.locator("#item-preview-card");
	const tile = page
		.locator("main button", {
			has: page.getByRole("img", { name: MINIGUN }),
		})
		.first();
	for (const theme of ["light", "dark"] as const) {
		await forceTheme(page, theme);
		await page.goto("/inventory/me?q=Giant+Heavy");
		await expect(tile).toBeVisible();
		await tile.scrollIntoViewIfNeeded();
		const at = await tile.boundingBox();
		await finger.hold({
			x: (at?.x ?? 0) + (at?.width ?? 0) / 2,
			y: (at?.y ?? 0) + (at?.height ?? 0) / 3,
		});
		await expect(card).toBeVisible();
		const half = await atRest(card);
		expect(half.height).toBeLessThanOrEqual(HALF + 1);
		await page.screenshot({ path: info.outputPath(`half-${theme}.png`) });

		// Its content pulls it up, and only then scrolls.
		const low = { x: PHONE.width / 2, y: PHONE.height - 90 };
		await finger.move(low, { y: -420 });
		const full = await heightOf(card);
		expect(full).toBeGreaterThan(half.height + 24);
		expect(full).toBeLessThan(PHONE.height);
		await page.screenshot({ path: info.outputPath(`full-${theme}.png`) });

		const grip = await handleOf(card);
		await page.touchscreen.tap(grip.x, grip.y);
		expect(await heightOf(card)).toBeCloseTo(half.height, -1);
		await finger.move(await handleOf(card), { y: 320 });
		await expect(card).toBeHidden();
	}
	await context.close();
});

test("the filters: their buttons stay in sight at both heights", async ({
	browser,
}, info) => {
	const { context, finger, page } = await openPhone(browser);
	for (const theme of ["light", "dark"] as const) {
		await forceTheme(page, theme);
		await page.goto("/shop?category=hat");
		await page
			.getByRole("button", { name: /filters/i })
			.filter({ visible: true })
			.last()
			.tap();
		const filters = page.getByRole("dialog");
		await expect(filters).toBeVisible();
		const half = await heightOf(filters);
		expect(half).toBeLessThanOrEqual(HALF + 1);
		const last = filters.getByRole("button").last();
		await expect(last).toBeInViewport({ ratio: 1 });
		await page.screenshot({
			path: info.outputPath(`filters-half-${theme}.png`),
		});
		const grip = await handleOf(filters);
		await page.touchscreen.tap(grip.x, grip.y);
		await expect.poll(() => heightOf(filters)).toBeGreaterThan(half + 24);
		await expect(last).toBeInViewport({ ratio: 1 });
		await page.screenshot({
			path: info.outputPath(`filters-full-${theme}.png`),
		});
		// A finger may also go down in two steps: to half, then shut.
		await finger.move(await handleOf(filters), { y: 330 });
		expect(await heightOf(filters)).toBeCloseTo(half, -1);
		await finger.move(await handleOf(filters), { y: 330 });
		await expect(filters).toBeHidden();
	}
	await context.close();
});

test("a form takes the room over the keyboard", async ({ browser }, info) => {
	const { api, context, page } = await openPhone(browser);
	const id = await writePost(api, { content: `Typed on a phone ${runId()}` });
	for (const theme of ["light", "dark"] as const) {
		await forceTheme(page, theme);
		await page.goto(`/activity/${id}?edit=1`);
		const form = page.getByRole("dialog", { name: "Edit post" });
		const box = form.getByRole("textbox").first();
		await expect(box).toContainText("Typed on a phone");
		await box.tap();
		// The browser of a test has no keyboard of its own.
		await page.evaluate((height) => {
			const shown = window.visualViewport;
			if (shown) {
				Object.defineProperty(shown, "height", {
					configurable: true,
					get: () => height,
				});
				shown.dispatchEvent(new Event("resize"));
			}
		}, OVER_KEYBOARD);
		const place = await atRest(form);
		expect(place.y).toBeGreaterThanOrEqual(0);
		expect(place.y + place.height).toBeLessThanOrEqual(OVER_KEYBOARD);
		const field = await box.boundingBox();
		expect((field?.y ?? 0) + 20).toBeLessThan(OVER_KEYBOARD);
		await page.screenshot({
			clip: { height: OVER_KEYBOARD, width: PHONE.width, x: 0, y: 0 },
			path: info.outputPath(`keyboard-${theme}.png`),
		});
	}
	await context.close();
});

test("a hold on a post opens its menu, and a short drawer has one height", async ({
	browser,
}, info) => {
	const { api, context, finger, page } = await openPhone(browser);
	const id = await writePost(api, { content: `Held on a phone ${runId()}` });
	for (const theme of ["light", "dark"] as const) {
		await forceTheme(page, theme);
		await page.goto("/activity");
		const post = page.locator(`#post-${id}`);
		await expect(post).toBeVisible();
		await post.scrollIntoViewIfNeeded();
		await page.waitForTimeout(500);
		const spot = await post.evaluate((el) => {
			const { height, left, top, width } = el.getBoundingClientRect();
			for (let y = top + 6; y < top + height; y += 6) {
				for (let x = left + width - 8; x > left; x -= 12) {
					const at = document.elementFromPoint(x, y);
					if (at && el.contains(at) && !at.closest("a,button,input,[role]")) {
						return { x, y };
					}
				}
			}
			return { x: left + width / 2, y: top + height / 2 };
		});
		await finger.hold(spot);
		const menu = page.getByRole("dialog", { name: "Post actions" });
		await expect(menu).toBeVisible();
		await atRest(menu);
		await page.screenshot({ path: info.outputPath(`menu-${theme}.png`) });
		await menu.getByText("Delete", { exact: true }).tap();
		const question = page.getByRole("alertdialog");
		await expect(question).toBeVisible();
		const own = await heightOf(question);
		expect(own).toBeLessThan(HALF);
		await finger.move(await handleOf(question), { y: -300 });
		expect(await heightOf(question)).toBeCloseTo(own, -1);
		await page.screenshot({ path: info.outputPath(`short-${theme}.png`) });
		await finger.move(await handleOf(question), { y: 200 });
		await expect(question).toBeHidden();
	}
	await context.close();
});

test("a swipe goes to the tab beside, and a pull loads a list again", async ({
	browser,
}) => {
	const { context, finger, page } = await openPhone(browser);
	await page.goto("/arcade/coinflips");
	const tabs = page.locator("[data-swipe-tabs]").last().getByRole("link");
	await expect(tabs.first()).toBeVisible();
	const [first, second] = await Promise.all(
		[0, 1].map((i) => tabs.nth(i).getAttribute("href"))
	);
	const middle = { x: PHONE.width / 2, y: HALF };
	await expect(async () => {
		await finger.swipe(middle, -130);
		await expect(page).toHaveURL(new RegExp(`${second}$`), { timeout: 3000 });
	}).toPass({ timeout: 20_000 });
	await expect(async () => {
		await finger.swipe(middle, 130);
		await expect(page).toHaveURL(new RegExp(`${first}$`), { timeout: 3000 });
	}).toPass({ timeout: 20_000 });

	await page.goto("/notifications");
	await expect(page.getByRole("button", { name: /^Filters/ })).toBeVisible();
	await page.waitForTimeout(1000);
	const again = page.waitForResponse(
		(res) => res.url().includes("/api/") && res.url().includes("notification")
	);
	await finger.move({ x: PHONE.width / 2, y: 300 }, { y: 260 });
	expect((await again).ok()).toBe(true);
	await context.close();
});
