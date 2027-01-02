// Puts SourceMod, REST in Pawn and the plugins-stable release, the one the live
// servers run, on a server at Alchemy. Shared by the test servers staff make
// (../test-servers/pack.ts, titantf/titan#667) and the servers players buy
// (../sponsored/shop/pack.ts, #672): each names its own plugins and brings its
// own target, so neither ever uses the key of the other. Every download is
// checked against its sha256. Doing it twice is safe.
import { createHash, randomBytes } from "node:crypto";

import { parseStableManifest, STABLE_MANIFEST_URL } from "../stable-build";
import { hostCall } from "./client";
import type { HostTarget } from "./targets";

const RELEASES = "https://github.com/titantf/titan/releases/download";
const MANIFEST_TIMEOUT_MS = 30_000;
const DOWNLOAD_TIMEOUT_MS = 2 * 60_000;
/** One change on the machine may take this long. */
export const STEP_TIMEOUT_MS = 5 * 60_000;
const DOWNLOAD_MAX_BYTES = 100 * 1024 * 1024;
const FILES_MAX = 5000;
/** Alchemy deletes this many paths in one call. */
const DELETE_MAX = 1000;

/**
 * REST in Pawn: titan-api does not load without it. As in
 * game/vendor/lock.json (../test-servers/pack.test.ts); another test puts its
 * own file here.
 */
export const RIPEXT = {
	sha256: "c3afa6173b2d5210110e139b00cfb03f04c5615f44840d83be46aa60fc497624",
	urls: [
		"https://github.com/ErikMinekus/sm-ripext/releases/download/1.3.2/sm-ripext-1.3.2-linux.zip",
		"https://github.com/titantf/hype/releases/download/game-vendor/sm-ripext-1.3.2-linux.zip",
	],
};

const PLUGIN_DIR = "addons/sourcemod/plugins/";
const SHA_RE = /^[0-9a-f]{64}$/;
const ASSET_RE = /^[A-Za-z0-9._-]{1,120}$/;
const PATH_RE = /^addons\/sourcemod\/[A-Za-z0-9 ._()+/-]{1,300}$/;
const UP_RE = /(?:^|\/)\.{0,2}(?:\/|$)/;
const API_CONFIG = "configs/titan/api.cfg";

export interface Release {
	/** Plugins of the release that must not run on this kind of server. */
	leftOut: string[];
	sha256: string;
	url: string;
	version: string;
}

/** The paths in a release of these plugins, named without `.smx`. */
export const pluginPaths = (names: readonly string[]): ReadonlySet<string> =>
	new Set(names.map((name) => `${PLUGIN_DIR}${name}.smx`));

/**
 * The release a plugins-stable manifest names, for a server that runs
 * `plugins` (`pluginPaths`) and no others; throws when it is not one.
 */
export function readRelease(
	manifest: unknown,
	plugins: ReadonlySet<string>
): Release {
	const build = parseStableManifest(manifest);
	const { files, zip } = (manifest ?? {}) as {
		files?: { path?: unknown }[];
		zip?: { asset?: unknown; sha256?: unknown };
	};
	const asset = String(zip?.asset ?? "");
	const sha256 = String(zip?.sha256 ?? "");
	if (
		!(
			build &&
			ASSET_RE.test(asset) &&
			SHA_RE.test(sha256) &&
			Array.isArray(files)
		) ||
		files.length === 0 ||
		files.length > FILES_MAX
	) {
		throw new Error("The newest Titan plugin release cannot be read");
	}
	const paths = files.map((file) => String(file.path ?? ""));
	if (paths.some((path) => !PATH_RE.test(path) || UP_RE.test(path))) {
		throw new Error("The Titan plugin release has a file in a strange place");
	}
	if (paths.some((path) => path.endsWith(API_CONFIG))) {
		throw new Error("The Titan plugin release has a Game API config in it");
	}
	const there = new Set(paths);
	const missing = [...plugins].filter((path) => !there.has(path));
	if (missing.length > 0) {
		throw new Error(
			`The Titan plugin release has no ${missing.map((path) => path.slice(PLUGIN_DIR.length)).join(", ")}`
		);
	}
	return {
		leftOut: paths.filter(
			(path) =>
				path.startsWith(PLUGIN_DIR) &&
				path.endsWith(".smx") &&
				!plugins.has(path)
		),
		sha256,
		url: `${RELEASES}/${build.tag}/${asset}`,
		version: build.version,
	};
}

async function get(
	url: string,
	timeoutMs: number,
	signal: AbortSignal
): Promise<Response> {
	const res = await fetch(url, {
		redirect: "follow",
		signal: AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]),
	});
	if (!res.ok) {
		throw new Error(`GitHub answered ${res.status}`);
	}
	return res;
}

async function download(
	urls: readonly string[],
	sha256: string,
	what: string,
	signal: AbortSignal
): Promise<Blob> {
	let problem = "";
	for (const url of urls) {
		try {
			// biome-ignore lint/performance/noAwaitInLoops: the next address is only for when this one fails
			const res = await get(url, DOWNLOAD_TIMEOUT_MS, signal);
			if (Number(res.headers.get("content-length")) > DOWNLOAD_MAX_BYTES) {
				problem = "it is too big";
				continue;
			}
			const data = await res.arrayBuffer();
			const got = createHash("sha256").update(new Uint8Array(data));
			if (got.digest("hex") === sha256) {
				return new Blob([data]);
			}
			problem = "the file is not the one it should be (sha256)";
		} catch (error) {
			signal.throwIfAborted();
			problem = error instanceof Error ? error.message : String(error);
		}
	}
	throw new Error(`${what} could not be downloaded: ${problem}`);
}

/** Put files into one folder of the server, over the ones that are there. */
export const upload = (
	target: HostTarget,
	dir: string,
	files: readonly { data: Blob; name: string }[],
	signal: AbortSignal
): Promise<unknown> => {
	const body = new FormData();
	for (const { data, name } of files) {
		body.append("files", data, name);
	}
	return hostCall(target, "POST", "/files/upload", {
		body,
		query: { path: dir },
		signal,
		timeoutMs: STEP_TIMEOUT_MS,
	});
};

/**
 * Put SourceMod, REST in Pawn and `plugins` of the newest release on the
 * server; its other plugins are taken off again. The game must have run once,
 * and has to start again before it uses any of this. `beforeChange` runs
 * before every change on the machine and stops the rest by throwing. Answers
 * the version that is on it.
 */
export async function putRelease(
	target: HostTarget,
	plugins: ReadonlySet<string>,
	signal: AbortSignal,
	beforeChange?: () => Promise<void>
): Promise<string> {
	const manifest = await get(STABLE_MANIFEST_URL, MANIFEST_TIMEOUT_MS, signal);
	const release = readRelease(await manifest.json(), plugins);
	const [titan, ripext] = await Promise.all([
		download([release.url], release.sha256, "The Titan plugins", signal),
		download(RIPEXT.urls, RIPEXT.sha256, "REST in Pawn", signal),
	]);
	const post = async (path: string, json: unknown) => {
		await beforeChange?.();
		await hostCall(target, "POST", path, {
			json,
			signal,
			timeoutMs: STEP_TIMEOUT_MS,
		});
	};
	await post("/source-mods/framework/install", {});
	const mark = randomBytes(4).toString("hex");
	const zips = [
		{ data: ripext, name: `titan-ripext-${mark}.zip` },
		{ data: titan, name: `titan-plugins-${mark}.zip` },
	];
	const trash = zips.map((zip) => `tf/${zip.name}`);
	await beforeChange?.();
	await upload(target, "tf", zips, signal);
	for (const path of [...trash]) {
		// biome-ignore lint/performance/noAwaitInLoops: one archive at a time on a small machine
		await post("/files/extract", { destination: "tf", path });
	}
	trash.push(...release.leftOut.map((path) => `tf/${path}`));
	for (let at = 0; at < trash.length; at += DELETE_MAX) {
		// biome-ignore lint/performance/noAwaitInLoops: one call is nearly always enough
		await post("/files/delete", { paths: trash.slice(at, at + DELETE_MAX) });
	}
	return release.version;
}

/**
 * How many people play on it. Null while the game does not answer with its
 * players: it is off, starting, or still being downloaded.
 */
export async function playersOn(
	target: HostTarget,
	signal: AbortSignal
): Promise<number | null> {
	const { state, stats } = await hostCall<{
		state?: string | null;
		stats?: { players?: { online?: unknown } | null } | null;
	}>(target, "GET", "/stats", { signal });
	return state === "running" && stats?.players
		? Number(stats.players.online) || 0
		: null;
}
