// Tests only: the machine of one bought server at Alchemy and GitHub's release
// files, in place of `fetch` (titantf/titan#672). ./fakes.testing.ts is the
// shop that sells it.
import { createHash } from "node:crypto";

import { pluginPaths, RIPEXT } from "../../hosts/titan-pack";
import { releaseManifest } from "../../test-servers/release.testing";
import { startAlchemy, stopAlchemy } from "./fakes.testing";
import { SHOP_PLUGINS } from "./pack";

export const MACHINE_ID = "0123456789abcdef01234567";
export const API_CONFIG_DIR = "tf/addons/sourcemod/configs/titan";
export const TOKEN_RE = /gs_[\w-]{43}/;

interface Change {
	/** What was sent, files and all. */
	body: string;
	/** "METHOD /path" below the server. */
	call: string;
	/** The folder of an upload. */
	dir: string | null;
}

interface FakeHost {
	/** Requests of any kind, to Alchemy and to GitHub. */
	asked: number;
	changes: Change[];
	/** Runs while a change is made. */
	during: (change: Change) => unknown;
	/** Every `authorization` Alchemy got. */
	keys: Set<string | null>;
	/** The server at Alchemy; null when it knows none. */
	machine: { externalRef?: string; id: string; status: string } | null;
	/** People on it; null while TF2 does not run. */
	players: number | null;
	refuses: (change: Change) => boolean;
}

const fresh = (): FakeHost => ({
	asked: 0,
	changes: [],
	during: () => undefined,
	keys: new Set(),
	machine: { id: MACHINE_ID, status: "active" },
	players: 0,
	refuses: () => false,
});

export const host: FakeHost = fresh();

/** "METHOD /path" of every change so far. */
export const changeList = (): string[] => host.changes.map(({ call }) => call);

/** The first upload into this folder. */
export const sentTo = (dir: string): string =>
	host.changes.find((change) => change.dir === dir)?.body ?? "";

/** The Game API token that was put on the server. */
export const sentToken = (): string =>
	TOKEN_RE.exec(sentTo(API_CONFIG_DIR))?.[0] ?? "";

/* --------------------------------- answers -------------------------------- */

const sha = (text: string) => createHash("sha256").update(text).digest("hex");

const refuse = (status: number, code: string, message: string) =>
	Response.json({ error: { code, message } }, { status });

function github(url: string): Response {
	if (url.endsWith("/plugins-stable/manifest.json")) {
		const plugins = pluginPaths([...SHOP_PLUGINS, "titan-hire"]);
		return Response.json(releaseManifest(sha("the plugins"), [...plugins]));
	}
	return new Response(url.includes("ripext") ? "the extension" : "the plugins");
}

const stats = () =>
	Response.json({
		state: "running",
		stats:
			host.players === null
				? {}
				: { players: { max: 32, online: host.players } },
	});

async function panel(url: URL, init: RequestInit = {}): Promise<Response> {
	host.keys.add(new Headers(init.headers).get("authorization"));
	const home = `/api/servers/${MACHINE_ID}`;
	if (!(host.machine && url.pathname.startsWith(home))) {
		return refuse(404, "not_found", "no such server");
	}
	const path = url.pathname.slice(home.length);
	const method = init.method ?? "GET";
	if (method === "GET") {
		return path === "/stats" ? stats() : Response.json(host.machine);
	}
	const change = {
		body: await new Response(init.body).text(),
		call: `${method} ${path}`,
		dir: url.searchParams.get("path"),
	};
	host.changes.push(change);
	await host.during(change);
	// A panel that repeats what it was sent.
	return host.refuses(change)
		? refuse(409, "disk_full", `no room for ${sentToken()}`)
		: Response.json({ ok: true });
}

const fakeFetch = (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
	host.asked += 1;
	const url = String(input);
	return url.startsWith("https://github.com/")
		? Promise.resolve(github(url))
		: panel(new URL(url), init);
};

/* ----------------------------- start and stop ----------------------------- */

const realRipext = RIPEXT.sha256;

/** A running machine without players and without plugins; before each test. */
export function startHost(): void {
	// The settings are the shop's; what answers is this machine.
	startAlchemy();
	Object.assign(host, fresh());
	RIPEXT.sha256 = sha("the extension");
	globalThis.fetch = Object.assign(fakeFetch, {
		preconnect: globalThis.fetch.preconnect,
	});
}

export function stopHost(): void {
	stopAlchemy();
	RIPEXT.sha256 = realRipext;
}
