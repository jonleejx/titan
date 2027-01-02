// How a large backpack of live titan.tf feels on a slow phone and a weak PC
// (the Web speed workflow with `backpack`, #1459), signed out: the first load,
// endless scrolling down to `DEPTH` items, a search and a type filter with few
// and with many items on the page, and opening an item's window. It looks at
// the public Inventory tab of a player with a few thousand items or more, found
// on the leaderboards: the same list as a player's own backpack. Who that is,
// is in no log or table. `SPEED_RUNS` fresh loads, the table has the median.
// `SPEED_MODES` is that of web-speed.mjs.
import { appendFileSync } from "node:fs";
import { cpus } from "node:os";
// biome-ignore lint/correctness/noUndeclaredDependencies: the workflow installs playwright-core next to this script in the Playwright image; the repo never does
import { chromium } from "playwright-core";

import { slowLine } from "./web-speed-line.mjs";
import { scrolling } from "./web-speed-scroll.mjs";

const SITE = "https://titan.tf";
const PLAYER_LINK = /\/u\/(\d{17})/g;
const PLAYER_NUMBER = /\d{17}/g;
const WORDS = /[\s,]+/;
/** A backpack with at least this many items, and how far down it is scrolled. */
const LARGE = 5000;
const DEPTH = 3000;
const LONGEST_MS = 45_000;
const SEARCH = "hat";
const runs = Number(process.env.SPEED_RUNS || 3);
const modes = (process.env.SPEED_MODES || "auto").split(WORDS).filter(Boolean);
const MBIT = 125_000;
const DEVICES = [
	{
		cpu: 6,
		down: 1.6 * MBIT,
		height: 844,
		latency: 150,
		name: "Slow phone",
		phone: true,
		width: 390,
	},
	{
		cpu: 4,
		down: 10 * MBIT,
		height: 768,
		latency: 40,
		name: "Weak PC",
		phone: false,
		width: 1366,
	},
];

/** The first player on the leaderboards with a large backpack all can see. */
async function largeBackpack() {
	const boards = await (await fetch(`${SITE}/leaderboards`)).text();
	const ids = new Set([...boards.matchAll(PLAYER_LINK)].map(([, id]) => id));
	for (const id of ids) {
		const answer = await fetch(
			`${SITE}/api/inventory/users/${id}/items?category=Any&limit=200&mode=inspect&order=1&page=1`
		);
		const page = answer.ok ? await answer.json() : null;
		if (page && page.total >= LARGE) {
			const [type] = [...page.facets.types].sort((a, b) => b.count - a.count);
			return { id, total: page.total, type: type.value };
		}
	}
	throw new Error("no player on the leaderboards has a large public backpack");
}

/** In the page, before its own code: paints, long tasks and answers to a tap. */
function record() {
	const seen = { blocked: 0, largest: 0, longest: 0, press: 0 };
	window.__backpack = seen;
	new PerformanceObserver((list) => {
		seen.largest = list.getEntries().at(-1).startTime;
	}).observe({ buffered: true, type: "largest-contentful-paint" });
	new PerformanceObserver((list) => {
		for (const { duration } of list.getEntries()) {
			seen.blocked += Math.max(0, duration - 50);
			seen.longest = Math.max(seen.longest, duration);
		}
	}).observe({ buffered: true, type: "longtask" });
	new PerformanceObserver((list) => {
		for (const { duration, interactionId } of list.getEntries()) {
			if (interactionId) {
				seen.press = Math.max(seen.press, duration);
			}
		}
	}).observe({ buffered: true, durationThreshold: 16, type: "event" });
}

const TILES = '[data-long-list="tiles"] button';
const WINDOW = '[role="dialog"]';
const GREY = ':is([data-slot="skeleton"], [skullet-rect])';

const countTiles = (page) =>
	page.evaluate((tiles) => document.querySelectorAll(tiles).length, TILES);

/** Does `act`, waits for `done` and says how long it took and what it blocked. */
async function timed(page, act, done, arg, settle = 1500) {
	await page.evaluate(() => {
		Object.assign(window.__backpack, { blocked: 0, longest: 0, press: 0 });
	});
	const start = performance.now();
	await act();
	await page.waitForFunction(done, arg, {
		polling: 50,
		timeout: LONGEST_MS,
	});
	const time = performance.now() - start;
	// The observers hear of a long task and of a tap a moment later.
	await page.waitForTimeout(settle);
	const { blocked, longest, press } = await page.evaluate(
		() => window.__backpack
	);
	return { blocked, longest, press, time };
}

/** The list's first tile is another one, and none of it is grey. */
const isOtherList = ({ before, grey, tiles }) => {
	const first = document.querySelector(tiles);
	return (
		first !== null &&
		first.textContent + first.innerHTML.length !== before &&
		!document.querySelector(`main ${grey}`)
	);
};

const firstTile = (page) =>
	page.evaluate((tiles) => {
		const first = document.querySelector(tiles);
		return first ? first.textContent + first.innerHTML.length : "";
	}, TILES);

/** The next list: `act` changes the search or the filter. */
async function otherList(page, act) {
	const before = await firstTile(page);
	return await timed(page, act, isOtherList, {
		before,
		grey: GREY,
		tiles: TILES,
	});
}

/** Opens the window of a tile in the middle of the screen, then closes it. */
async function openTile(page, device) {
	// On a fresh page the list starts below the screen, where no tap lands.
	await page.evaluate((tiles) => {
		const first = document.querySelector(tiles);
		if (first.getBoundingClientRect().top > window.innerHeight / 2) {
			first.scrollIntoView({ behavior: "instant", block: "center" });
		}
	}, TILES);
	await page.waitForTimeout(1000);
	// Asked of the screen: the box of every tile would lay them all out.
	const at = await page.evaluate((tiles) => {
		for (const off of [0, 20, -20, 60, -60]) {
			for (let x = 5; x < window.innerWidth; x += 10) {
				const y = window.innerHeight / 2 + off;
				const tile = document.elementFromPoint(x, y)?.closest(tiles);
				if (tile) {
					const box = tile.getBoundingClientRect();
					return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
				}
			}
		}
		throw new Error("no item in the middle of the screen");
	}, TILES);
	const opened = await timed(
		page,
		() =>
			device.phone
				? page.touchscreen.tap(at.x, at.y)
				: page.mouse.click(at.x, at.y),
		({ dialog, grey }) => {
			const shown = document.querySelector(dialog);
			return shown !== null && !shown.querySelector(grey);
		},
		{ dialog: WINDOW, grey: GREY }
	);
	await page.keyboard.press("Escape");
	await page.waitForFunction(
		(dialog) => !document.querySelector(dialog),
		WINDOW,
		{ timeout: LONGEST_MS }
	);
	await page.waitForTimeout(1000);
	return opened;
}

const toTop = async (page) => {
	await page.evaluate(() => window.scrollTo({ behavior: "instant", top: 0 }));
	await page.waitForTimeout(1500);
};

const chooseType = (page, type) =>
	otherList(page, () =>
		page.evaluate((name) => {
			window.history.replaceState(
				null,
				"",
				`?category=${encodeURIComponent(name)}`
			);
		}, type)
	);

/**
 * The search and the type filter, each on and off again, from the top. Only the
 * search starts with all items read so far: the list it leaves keeps its first
 * page, which the steps after it come back to.
 */
async function narrow(page, type) {
	await toTop(page);
	const field = page.locator('main input[type="search"]').first();
	const search = await otherList(page, () =>
		field.pressSequentially(SEARCH, { delay: 120 })
	);
	const cleared = await otherList(page, () => field.fill(""));
	const filter = await chooseType(page, type);
	const unfiltered = await otherList(page, () =>
		page.evaluate(() => {
			window.history.replaceState(null, "", window.location.pathname);
		})
	);
	return { cleared, filter, search, unfiltered };
}

/** The first Tab from the first tile: browsers look for the next stop then. */
async function firstTab(page) {
	await toTop(page);
	await page.evaluate(
		(tiles) => document.querySelector(tiles).focus({ preventScroll: true }),
		TILES
	);
	return await timed(
		page,
		() => page.keyboard.press("Tab"),
		(tiles) => document.activeElement !== document.querySelector(tiles),
		TILES
	);
}

/** In the page: the end of the list on the screen, not that of the page. */
const showEnd = ({ button, tiles }) => {
	const more = [...document.querySelectorAll("main button")].find(
		({ textContent }) => textContent.trim() === button
	);
	const end = more ?? [...document.querySelectorAll(tiles)].at(-1);
	end.scrollIntoView({ behavior: "instant", block: "center" });
	const { height, left, top, width } = end.getBoundingClientRect();
	return more ? { x: left + width / 2, y: top + height / 2 } : null;
};

/**
 * Down to `DEPTH` items, page after page. Beside the list, a player's side
 * column can be the longer one, so the bottom of the page is not its end. On a
 * phone that column is below the list, which then only grows by its button.
 */
async function scrollDown(page, device, settle) {
	const end = { button: "Load more items", tiles: TILES };
	const pages = [];
	let tiles = await countTiles(page);
	while (tiles < DEPTH) {
		let at = null;
		if (device.phone) {
			at = await page.evaluate(showEnd, end);
			if (!at) {
				throw new Error(`no button for more after ${tiles} items`);
			}
			await page.waitForTimeout(500);
			at = await page.evaluate(showEnd, end);
		}
		pages.push(
			await timed(
				page,
				() =>
					at ? page.touchscreen.tap(at.x, at.y) : page.evaluate(showEnd, end),
				({ before, selector }) =>
					document.querySelectorAll(selector).length > before,
				{ before: tiles, selector: TILES },
				settle
			)
		);
		tiles = await countTiles(page);
	}
	return pages;
}

async function visit(browser, device, mode, { id, type }) {
	const line = await slowLine(device);
	let context;
	let step = "the first load";
	try {
		context = await browser.newContext({
			colorScheme: "dark",
			deviceScaleFactor: device.phone ? 2 : 1,
			hasTouch: device.phone,
			isMobile: device.phone,
			proxy: { server: line.server },
			viewport: { height: device.height, width: device.width },
		});
		await context.addCookies([
			{
				name: "titan-look",
				url: SITE,
				value: `accent%3Dtitan%26lite%3D${mode}`,
			},
		]);
		const page = await context.newPage();
		await page.addInitScript(record);
		if (mode === "auto") {
			// The site leaves a browser driven by a program out of "Auto".
			await page.addInitScript(() => {
				Object.defineProperty(navigator, "webdriver", { get: () => false });
			});
		}
		const cdp = await context.newCDPSession(page);
		await cdp.send("Emulation.setCPUThrottlingRate", { rate: device.cpu });
		await page.goto(`${SITE}/u/${id}/inventory`, {
			timeout: 120_000,
			waitUntil: "load",
		});
		const loaded = await page.evaluate(() => performance.now());
		await page.waitForTimeout(Math.max(4000, 15_000 - loaded));
		const load = await page.evaluate(() => ({ ...window.__backpack }));
		step = "opening an item on the first page";
		const open = await openTile(page, device);
		step = "search and filter on the first page";
		const few = await narrow(page, type);
		step = "scrolling on the first page";
		await page.evaluate(
			(tiles) =>
				document
					.querySelector(tiles)
					.scrollIntoView({ behavior: "instant", block: "center" }),
			TILES
		);
		await page.waitForTimeout(1000);
		const scrollFew = await scrolling(page, cdp, 20);
		step = "scrolling down";
		const pages = await scrollDown(page, device);
		const scrollMany = await scrolling(page, cdp);
		step = "opening an item far down";
		const openDeep = await openTile(page, device);
		step = "the first Tab far down";
		const tab = await firstTab(page);
		await cdp.send("HeapProfiler.enable");
		await cdp.send("HeapProfiler.collectGarbage");
		const { usedSize } = await cdp.send("Runtime.getHeapUsage");
		const elements = await page.evaluate(
			() => document.querySelectorAll("*").length
		);
		step = "search and filter far down";
		const many = await narrow(page, type);
		step = "scrolling down again";
		await scrollDown(page, device, 500);
		await toTop(page);
		step = "a type filter far down";
		const typeDeep = await chooseType(page, type);
		return {
			elements,
			few,
			heap: usedSize / 1_048_576,
			load,
			many,
			open,
			openDeep,
			pages,
			scrollFew,
			scrollMany,
			tab,
			typeDeep,
		};
	} catch (error) {
		throw new Error(`${step}: ${error}`, { cause: error });
	} finally {
		await context?.close();
		line.close();
	}
}

const median = (values) =>
	[...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];
const seconds = (value) => `${(value / 1000).toFixed(2)} s`;
const milliseconds = (value) => `${Math.round(value)} ms`;

/** A step as "0.84 s, longest block 212 ms, tap 120 ms". */
const stepOf = (results, pick) => {
	const of = (key) => median(results.map((result) => pick(result)[key]));
	return `${seconds(of("time"))}, block ${milliseconds(of("longest"))}, press ${milliseconds(of("press"))}`;
};
/** A scroll as "49 fps, page busy 60% (script 5%, style and layout 20%)". */
const scrollOf = (results, pick) => {
	const of = (key) => median(results.map((result) => pick(result)[key]));
	const percent = (key) => `${Math.round(of(key) * 100)}%`;
	return `${of("frames").toFixed(0)} fps, page busy ${percent("busy")} (script ${percent("script")}, style and layout ${percent("layout")})`;
};
const LISTS = [
	["Search", "search"],
	["Search cleared", "cleared"],
	["Type chosen", "filter"],
	["All types again", "unfiltered"],
];

/** One row for each thing a player does. */
function rowsOf(results) {
	const number = (pick, show) => show(median(results.map(pick)));
	const last = (result) => result.pages.at(-1);
	return [
		["Largest paint", number(({ load }) => load.largest, seconds)],
		["Blocked in the load", number(({ load }) => load.blocked, seconds)],
		["Open an item, first page", stepOf(results, ({ open }) => open)],
		...LISTS.map(([title, key]) => [
			`${title}, first page`,
			stepOf(results, ({ few }) => few[key]),
		]),
		["Scrolling, first page", scrollOf(results, ({ scrollFew }) => scrollFew)],
		["Second page of the list", stepOf(results, ({ pages }) => pages[0])],
		[`Page at ${DEPTH} items`, stepOf(results, last)],
		[
			`Scrolling at ${DEPTH} items`,
			scrollOf(results, ({ scrollMany }) => scrollMany),
		],
		[
			`Open an item at ${DEPTH} items`,
			stepOf(results, ({ openDeep }) => openDeep),
		],
		[`First Tab at ${DEPTH} items`, stepOf(results, ({ tab }) => tab)],
		[
			`Type chosen at ${DEPTH} items`,
			stepOf(results, ({ typeDeep }) => typeDeep),
		],
		...LISTS.map(([title, key]) => [
			// After the search the list is back at its first page (narrow).
			`${title} ${key === "search" ? "at" : "after a search at"} ${DEPTH} items`,
			stepOf(results, ({ many }) => many[key]),
		]),
		[
			`Memory (JS) at ${DEPTH} items`,
			number(
				({ heap }) => heap,
				(value) => `${value.toFixed(0)} MB`
			),
		],
		[`Elements at ${DEPTH} items`, number(({ elements }) => elements, String)],
	];
}

const backpack = await largeBackpack();
console.log(
	`A backpack of about ${Math.round(backpack.total / 1000)},000 items`
);
const chrome = await chromium.launch({ args: ["--enable-unsafe-swiftshader"] });
const lines = [];
let failed = 0;
for (const device of DEVICES) {
	for (const mode of modes) {
		const results = [];
		for (let run = 0; run < runs; run += 1) {
			try {
				results.push(await visit(chrome, device, mode, backpack));
			} catch (error) {
				console.error(
					`${device.name} ${mode}: ${String(error).replaceAll(PLAYER_NUMBER, "(player)").slice(0, 300)}`
				);
			}
		}
		if (results.length === 0) {
			failed += 1;
			continue;
		}
		lines.push(
			`**${device.name}, low performance mode ${mode}, ${results.length} loads**`,
			"",
			"| Step | Median |",
			"| --- | --- |",
			...rowsOf(results).map((row) => `| ${row.join(" | ")} |`),
			""
		);
	}
}
await chrome.close();
lines.push(
	`Machine: ${cpus()[0]?.model ?? "unknown"}, ${cpus().length} threads. "block": the longest time the page could not answer, "press": a key or a tap to the next paint.`
);
console.log(lines.join("\n"));
if (process.env.GITHUB_STEP_SUMMARY) {
	appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${lines.join("\n")}\n`);
}
if (failed > 0) {
	process.exit(1);
}
