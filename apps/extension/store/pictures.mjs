// The store pictures (store/LISTING.md), taken by the Extension store files
// workflow: the production build in Chromium, signed out, showing what
// titan.tf answers at that moment. Nothing in them is made up, and the script
// stops when the popup has no live server to show.
//
//   node store/pictures.mjs <out dir>     after `bun run zip`
//
// Writes JPEGs, because both stores take them and they have no transparency,
// which the Chrome Web Store refuses in a PNG:
//   popup-light.jpg, popup-dark.jpg   1280x800, the store's screenshots
//   tile.jpg                          440x280, Chrome's small promo tile
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { chromium } from "@playwright/test";

const APP = fileURLToPath(new URL("..", import.meta.url));
const BUILD = join(APP, ".output/chrome-mv3");
const MARK = join(APP, "../web/public/brand/kit/logo/titan-mark-ink.svg");
const FONT = join(APP, "assets/fonts/HankenGrotesk-Variable.woff2");
const OUT = process.argv[2] ?? join(APP, ".output/pictures");

const BLUE = "#4BDEFF";
const INK = "#111921";
/** The popup's own width (style.css) and the tallest popup a browser opens. */
const POPUP = { height: 600, width: 340 };

const dataUrl = (type, bytes) =>
	`data:${type};base64,${Buffer.from(bytes).toString("base64")}`;

/** The popup as the browser opens it: `end` is the same popup scrolled down. */
async function popupPicture(opened, address, { colorScheme, end }) {
	const page = await opened.newPage();
	await page.emulateMedia({ colorScheme });
	await page.goto(address);
	await page.locator("ul li a").first().waitFor({ timeout: 30_000 });
	const notices = await page.locator(".notice").allTextContents();
	if (notices.length > 0) {
		throw new Error(`The popup shows a notice: ${notices.join(" / ")}`);
	}
	await page.getByText("Not signed in").waitFor();
	const height = await page.evaluate(async (toEnd) => {
		await document.fonts.ready;
		if (toEnd) {
			window.scrollTo(0, document.body.scrollHeight);
		}
		return Math.ceil(document.body.getBoundingClientRect().height);
	}, end);
	const shown = Math.min(height, POPUP.height);
	const png = await page.screenshot({
		clip: { height: shown, width: POPUP.width, x: 0, y: 0 },
	});
	await page.close();
	return { png, shown };
}

/** A 1280x800 page: the popup on the right, what it does on the left. */
function screenshotPage({ back, popup, text, title, words }) {
	const width = 400;
	const height = Math.round((popup.shown * width) / POPUP.width);
	return `<!doctype html><html lang="en"><style>
@font-face { font-family: Hanken; font-weight: 100 900; src: url("${dataUrl("font/woff2", readFileSync(FONT))}"); }
body { display: flex; align-items: center; justify-content: space-between; width: 1280px; height: 800px; margin: 0; padding: 0 120px 0 96px; box-sizing: border-box; font-family: Hanken; color: ${words}; background: ${back}; }
div { width: 560px; }
h1 { margin: 0 0 20px; font-size: 68px; font-weight: 800; line-height: 1.05; letter-spacing: -0.03em; }
p { margin: 0; font-size: 27px; font-weight: 500; line-height: 1.4; }
img { display: block; width: ${width}px; height: ${height}px; border-radius: 14px; box-shadow: 0 18px 50px rgb(0 0 0 / 35%); }
</style><div><h1>${title}</h1><p>${text}</p></div><img alt="" src="${dataUrl("image/png", popup.png)}"></html>`;
}

/** Chrome's tile is small: the mark alone, no words. */
const tilePage = () => `<!doctype html><html lang="en"><style>
body { display: grid; place-items: center; width: 440px; height: 280px; margin: 0; background: ${BLUE}; }
img { height: 216px; }
</style><img alt="" src="${dataUrl("image/svg+xml", readFileSync(MARK))}"></html>`;

async function save(chrome, name, html, viewport) {
	const page = await chrome.newPage({ viewport });
	await page.setContent(html);
	await page.evaluate(async () => {
		await document.fonts.ready;
		await Promise.all([...document.images].map((image) => image.decode()));
	});
	await page.screenshot({
		path: join(OUT, `${name}.jpg`),
		quality: 100,
		type: "jpeg",
	});
	await page.close();
}

mkdirSync(OUT, { recursive: true });

const context = await chromium.launchPersistentContext("", {
	args: [`--disable-extensions-except=${BUILD}`, `--load-extension=${BUILD}`],
	// Extensions need full Chromium (new headless), not the headless shell.
	channel: "chromium",
	deviceScaleFactor: 3,
	headless: true,
	viewport: POPUP,
});
const worker =
	context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"));
const url = `chrome-extension://${new URL(worker.url()).host}/popup.html`;
const light = await popupPicture(context, url, {
	colorScheme: "light",
	end: false,
});
const dark = await popupPicture(context, url, {
	colorScheme: "dark",
	end: true,
});
await context.close();

const browser = await chromium.launch({ channel: "chromium" });
const screen = { height: 800, width: 1280 };
await save(
	browser,
	"popup-light",
	screenshotPage({
		back: BLUE,
		popup: light,
		text: "The busiest Titan servers with their map and players. Press one to join it in Team Fortress 2.",
		title: "See who is playing",
		words: INK,
	}),
	screen
);
await save(
	browser,
	"popup-dark",
	screenshotPage({
		back: INK,
		popup: dark,
		text: "Servers, Market, Forum and Inventory are one press away, in the light or dark look of your browser.",
		title: "All of titan.tf in reach",
		words: "#FFFFFF",
	}),
	screen
);
await save(browser, "tile", tilePage(), { height: 280, width: 440 });
await browser.close();
