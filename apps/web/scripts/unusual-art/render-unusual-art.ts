// Draws the stills of the Unusual effects for avatars (#1897):
// <out>/<TF2's effect id, or the name of one of our own>.webp, for apps/web/public/art/unusual. An avatar in a list
// shows the still, and one on a profile shows it until the effect plays.
// Next to them it writes unusual-frames.json, for packages/site/src/components/flair: the effects that need a frame of
// their own, also those it did not draw. Commit it with the stills, or the effect jumps when it starts to play.
//
//   bun apps/web/scripts/unusual-art/render-unusual-art.ts --out <dir> [ids]
//
// Without ids it draws the effects the Wardrobe has and the folder has not:
// after a TF2 update that brings new ones. "all" draws every one again. The
// effects come from titan.tf, so this runs on GitHub Actions:
//   gh workflow run item-art.yml -f unusuals=true -f items=""
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
	DRAWN_EFFECTS,
	type DrawnEffect,
	drawnEffect,
} from "@hype/contracts/drawn-effects";
import type { WardrobeCatalog } from "@hype/contracts/wardrobe";
import { unusualEffectId } from "@hype/contracts/wardrobe-tf2";
import { chromium } from "@playwright/test";
import { build, serve } from "bun";

import KNOWN_FRAMES from "../../../../packages/site/src/components/flair/unusual-frames.json";
import type { StillPage } from "./still-page";

const SITE = "https://titan.tf";
const AGENT = { headers: { "user-agent": "titan-unusual-art/1.0" } };
const STILLS = join(import.meta.dir, "../../public/art/unusual");
/** The box of the effect on the largest avatar of a list, twice as sharp. */
const SIZE = { height: 128, quality: 0.8, width: 224 };
/** Effects that draw little at their start: seconds until they are full. */
const LATER: Record<number, number> = {
	85: 7,
	86: 7,
	229: 9,
	230: 9,
	231: 9,
	3007: 11.25,
	3020: 6.75,
	3154: 12,
	3156: 12,
	3208: 3,
};

const args = process.argv.slice(2);
const at = args.indexOf("--out");
const out = at < 0 ? "unusual-art" : (args[at + 1] ?? "unusual-art");
const words = args.filter((_, i) => at < 0 || (i !== at && i !== at + 1));

type Wanted = DrawnEffect | number;

async function effects(): Promise<Wanted[]> {
	const named = words.flatMap(
		(word): Wanted[] | Wanted =>
			drawnEffect(`unusual-${word}`) ?? (Number(word) > 0 ? Number(word) : [])
	);
	if (named.length > 0) {
		return named;
	}
	const answer = await fetch(`${SITE}/api/wardrobe/catalog`, AGENT);
	if (!answer.ok) {
		throw new Error(`the list of effects: HTTP ${answer.status}`);
	}
	const { items } = (await answer.json()) as WardrobeCatalog;
	const all: Wanted[] = [
		...DRAWN_EFFECTS,
		...items.flatMap(({ id }) => unusualEffectId(id) ?? []),
	];
	return all.filter(
		(id) => words.includes("all") || !existsSync(join(STILLS, `${id}.webp`))
	);
}

const wanted = await effects();
mkdirSync(out, { recursive: true });
const built = await build({
	entrypoints: [join(import.meta.dir, "render-unusual-art-page.ts")],
	minify: true,
	target: "browser",
});
if (!built.success) {
	console.error(built.logs.join("\n"));
	process.exit(1);
}
const code = await built.outputs[0]?.text();

const server = serve({
	fetch: async (req) => {
		const { pathname } = new URL(req.url);
		if (pathname.startsWith("/assets/")) {
			const answer = await fetch(`${SITE}${pathname}`, AGENT);
			return new Response(await answer.arrayBuffer(), {
				headers: {
					// the page opens each effect twice
					"cache-control": "max-age=3600",
					"content-type":
						answer.headers.get("content-type") ?? "application/octet-stream",
				},
				status: answer.status,
			});
		}
		return pathname === "/page.js"
			? new Response(code, { headers: { "content-type": "text/javascript" } })
			: new Response('<script type="module" src="/page.js"></script>', {
					headers: { "content-type": "text/html" },
				});
	},
	hostname: "127.0.0.1",
	idleTimeout: 120,
	port: 0,
});

const failures: string[] = [];
const frames = new Map<string, number[]>(Object.entries(KNOWN_FRAMES));
const short = (n: number) => Math.round(n * 1000) / 1000;
const browser = await chromium.launch({
	args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
});
try {
	const page = await browser.newPage();
	await page.goto(`http://127.0.0.1:${server.port}/`);
	await page.waitForFunction("window.ready");
	for (const effect of wanted) {
		try {
			// biome-ignore lint/performance/noAwaitInLoops: one effect at a time on the runner's processor
			const still = await page.evaluate(
				(want) => (window as unknown as StillPage).still(want),
				{ ...SIZE, effect, later: LATER[Number(effect)] ?? 0 }
			);
			if (!still) {
				throw new Error("it draws nothing");
			}
			writeFileSync(
				join(out, `${effect}.webp`),
				Buffer.from(still.picture, "base64")
			);
			const { frame } = still;
			if (frame) {
				frames.set(`${effect}`, [frame.x, frame.y, frame.high].map(short));
			} else {
				frames.delete(`${effect}`);
			}
		} catch (e) {
			failures.push(`${effect}: ${(e as Error).message}`);
		}
	}
} finally {
	await browser.close();
	server.stop(true);
}
const lines = [...frames]
	.sort(([a], [b]) => a.localeCompare(b, "en", { numeric: true }))
	.map(([id, frame]) => `  "${id}": [${frame.join(", ")}]`);
writeFileSync(
	join(out, "unusual-frames.json"),
	lines.length > 0 ? `{\n${lines.join(",\n")}\n}\n` : "{}\n"
);
console.log(`${wanted.length - failures.length} of ${wanted.length} drawn`);
if (failures.length > 0) {
	console.error(failures.join("\n"));
	process.exit(1);
}
