/// <reference types="bun" />
// The app has its own names for the website's colours. They stay equal, and
// text keeps WCAG AA on every fill it sits on.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const APP = join(import.meta.dir, "..");
const read = (path: string) => readFileSync(join(APP, path), "utf8");

const app = read("global.css");
const site = read("../../packages/ui/src/styles/globals.css");
const [siteDark, appDark] = [".dark {", "@variant dark {"];
const themes = {
	dark: {
		app: app.slice(app.indexOf(appDark)),
		site: site.slice(site.indexOf(siteDark)),
	},
	light: {
		app: app.slice(app.indexOf("@variant light {"), app.indexOf(appDark)),
		site: site.slice(site.indexOf(":root"), site.indexOf(siteDark)),
	},
};

/** The app's name for a colour, and the website's. */
const PAIRS = {
	accent: "primary",
	"accent-foreground": "primary-foreground",
	background: "background",
	danger: "destructive",
	default: "secondary",
	"field-background": "muted",
	focus: "ring",
	foreground: "foreground",
	link: "brand-text",
	muted: "muted-foreground",
	success: "success",
	surface: "card",
	"surface-secondary": "secondary",
	"surface-tertiary": "accent",
	warning: "warning",
};

const TEXTS = ["foreground", "muted", "link", "danger", "success", "warning"];
const FILLS = [
	"background",
	"surface",
	"surface-secondary",
	"surface-tertiary",
	"default",
	"field-background",
];

type Oklch = [number, number, number];

/** The first value of a name: both files set a theme's own block first. */
function token(css: string, name: string): Oklch {
	const match = css.match(
		new RegExp(`--${name}:\\s*oklch\\(([\\d.]+) ([\\d.]+) ([\\d.]+)\\)`)
	);
	if (!match) {
		throw new Error(`--${name} not found`);
	}
	return [Number(match[1]), Number(match[2]), Number(match[3])];
}

const clamp = (x: number) => Math.min(1, Math.max(0, x));

/** WCAG relative luminance of an OKLCH colour. */
function luminance([l, c, h]: Oklch): number {
	const a = c * Math.cos((h * Math.PI) / 180);
	const b = c * Math.sin((h * Math.PI) / 180);
	const l1 = (l + 0.396_337_777_4 * a + 0.215_803_757_3 * b) ** 3;
	const m1 = (l - 0.105_561_345_8 * a - 0.063_854_172_8 * b) ** 3;
	const s1 = (l - 0.089_484_177_5 * a - 1.291_485_548 * b) ** 3;
	const red =
		4.076_741_662_1 * l1 - 3.307_711_591_3 * m1 + 0.230_969_929_2 * s1;
	const green =
		-1.268_438_004_6 * l1 + 2.609_757_401_1 * m1 - 0.341_319_396_5 * s1;
	const blue =
		-0.004_196_086_3 * l1 - 0.703_418_614_7 * m1 + 1.707_614_701 * s1;
	return 0.2126 * clamp(red) + 0.7152 * clamp(green) + 0.0722 * clamp(blue);
}

function contrast(css: string, text: string, fill: string): number {
	const [a, b] = [luminance(token(css, text)), luminance(token(css, fill))];
	return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

for (const [name, css] of Object.entries(themes)) {
	describe(`the ${name} theme`, () => {
		test("has the website's colours", () => {
			for (const [ours, theirs] of Object.entries(PAIRS)) {
				expect([ours, token(css.app, ours)]).toEqual([
					ours,
					token(css.site, theirs),
				]);
			}
		});

		test("keeps text at 4.5 to 1 on every fill", () => {
			for (const text of TEXTS) {
				for (const fill of FILLS) {
					expect(contrast(css.app, text, fill)).toBeGreaterThanOrEqual(4.5);
				}
			}
		});

		test("keeps the words on a filled button at 4.5 to 1", () => {
			for (const fill of ["accent", "danger", "success", "warning"]) {
				expect(
					contrast(css.app, `${fill}-foreground`, fill)
				).toBeGreaterThanOrEqual(4.5);
			}
		});

		test("draws no lines", () => {
			for (const line of ["border", "separator", "field-border"]) {
				expect(css.app).toContain(`--${line}: transparent;`);
			}
		});
	});
}
