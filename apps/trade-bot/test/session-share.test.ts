// session.json and state.json in SESSION_SHARE_DIR: there only while the bot is
// signed in, and only in a folder in memory. Needs a real one (/dev/shm, Linux).
import { afterEach, beforeEach, describe, expect, jest, test } from "bun:test";
import {
	chmodSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmSync,
	statSync,
	writeFileSync,
} from "node:fs";
import { join } from "node:path";

import { sleep } from "../src/backoff";
import { ConfigError, loadConfig } from "../src/config";
import { SESSION_FILE, STATE_FILE } from "../src/session-share";
import { TOKEN_ONLY } from "./env-fixtures";
import { BOT, makeBot } from "./fake-steam-bot";

const MEMORY = "/dev/shm";
const DISK = "/var/tmp";
const COOKIE = "steamLoginSecure=web-session-value-0123456789";
const COOKIES = ["sessionid=abcdef0123456789", COOKIE];
const NEWER = ["sessionid=abcdef0123456789", "steamLoginSecure=newer-value"];

let dir: string;
const at = (name: string) => join(dir, name);
const read = (name: string) => JSON.parse(readFileSync(at(name), "utf8"));
const shared = () => existsSync(at(SESSION_FILE));

function setup(folder: string | null = dir) {
	const made = makeBot(folder ? { SESSION_SHARE_DIR: folder } : {});
	const { client } = made;
	return {
		...made,
		dropped: () => {
			client.emit("disconnected", 3, "NoConnection");
			client.steamID = null;
		},
		online: (steamId = BOT) => {
			client.steamID = { getSteamID64: () => steamId };
			client.emit("loggedOn");
		},
		webSession: (cookies = COOKIES) =>
			client.emit("webSession", "sid", cookies),
	};
}

/** setCookies answers only when the test says so. */
function holdCookies({ manager }: ReturnType<typeof setup>) {
	const waiting: ((err: Error | null) => void)[] = [];
	manager.setCookies = (_cookies, cb) => {
		waiting.push(cb);
	};
	return (err: Error | null = null) => waiting.shift()?.(err);
}

describe.skipIf(!existsSync(MEMORY))("the shared web session", () => {
	beforeEach(() => {
		dir = mkdtempSync(join(MEMORY, "session-share-"));
	});

	afterEach(() => {
		jest.useRealTimers();
		chmodSync(dir, 0o700);
		rmSync(dir, { force: true, recursive: true });
	});

	test("off unless the folder is set: nothing is written", () => {
		const { bot, events, online, webSession } = setup(null);
		bot.start();
		online();
		webSession();
		bot.shutdown();
		expect(readdirSync(dir)).toEqual([]);
		expect(events.alerts).toEqual([]);
		expect(loadConfig(TOKEN_ONLY).config.SESSION_SHARE_DIR).toBeUndefined();
	});

	test("signed in with a session that works: both files, for the group only", () => {
		const { bot, online, webSession } = setup();
		bot.start();
		expect(read(STATE_FILE)).toEqual({
			lastSignInAt: null,
			now: expect.any(String),
			online: false,
			steamId: null,
		});
		online();
		expect(shared()).toBe(false);
		webSession();
		const session = read(SESSION_FILE);
		const state = read(STATE_FILE);
		expect(session).toEqual({
			cookies: COOKIES,
			lastSignInAt: state.lastSignInAt,
			madeAt: expect.any(String),
			steamId: BOT,
		});
		expect(Date.parse(session.madeAt)).toBeGreaterThanOrEqual(
			Date.parse(session.lastSignInAt)
		);
		expect(state).toMatchObject({ online: true, steamId: BOT });
		expect(JSON.stringify(state)).not.toContain("steamLoginSecure");
		expect(readdirSync(dir).sort()).toEqual([SESSION_FILE, STATE_FILE]);
		for (const name of [SESSION_FILE, STATE_FILE]) {
			expect(statSync(at(name)).mode % 0o1000).toBe(0o640);
		}
		bot.shutdown();
	});

	test("state.json is written again every 30 seconds until the bot stops", () => {
		jest.useFakeTimers();
		const { bot } = setup();
		bot.start();
		for (let round = 0; round < 2; round += 1) {
			rmSync(at(STATE_FILE));
			jest.advanceTimersByTime(29_999);
			expect(existsSync(at(STATE_FILE))).toBe(false);
			jest.advanceTimersByTime(1);
			expect(existsSync(at(STATE_FILE))).toBe(true);
		}
		bot.shutdown();
		rmSync(at(STATE_FILE));
		jest.advanceTimersByTime(60_000);
		expect(existsSync(at(STATE_FILE))).toBe(false);
	});

	test("a session Steam's web side refused is not shared, and the older one goes", () => {
		const made = setup();
		const { bot, online, webSession } = made;
		bot.start();
		online();
		webSession();
		expect(shared()).toBe(true);
		const answer = holdCookies(made);
		webSession(NEWER);
		expect(read(SESSION_FILE).cookies).toEqual(COOKIES);
		answer(new Error("refused"));
		expect(shared()).toBe(false);
		bot.shutdown();
	});

	test("a refresh in the middle replaces the session, the sign-in stays", () => {
		const { bot, online, webSession } = setup();
		bot.start();
		online();
		webSession();
		const first = read(SESSION_FILE);
		webSession(NEWER);
		const second = read(SESSION_FILE);
		expect(second.cookies).toEqual(NEWER);
		expect(second.lastSignInAt).toBe(first.lastSignInAt);
		expect(Date.parse(second.madeAt)).toBeGreaterThanOrEqual(
			Date.parse(first.madeAt)
		);
		bot.shutdown();
	});

	test("gone when the bot is offline, and back with the next session", () => {
		const { bot, client, dropped, online, webSession } = setup();
		const failed = () =>
			client.emit("error", Object.assign(new Error("gone"), { eresult: 3 }));
		bot.start();
		for (const leave of [dropped, failed]) {
			online();
			webSession();
			expect(shared()).toBe(true);
			leave();
			expect(shared()).toBe(false);
			expect(read(STATE_FILE)).toMatchObject({
				lastSignInAt: null,
				online: false,
				steamId: null,
			});
		}
		bot.shutdown();
	});

	test("a second sign-in takes the session of the first one away", () => {
		const { bot, online, webSession } = setup();
		bot.start();
		online();
		webSession();
		online(); // steam-user reconnected and nobody saw it leave
		expect(shared()).toBe(false);
		expect(read(STATE_FILE).online).toBe(true);
		bot.shutdown();
	});

	test("gone when the bot stops, and a late session or sign-in stays out", () => {
		const made = setup();
		const { bot, online, webSession } = made;
		bot.start();
		online();
		webSession();
		const answer = holdCookies(made);
		webSession(NEWER);
		bot.share.stop(); // the first step of the stop, Steam is still there
		expect(shared()).toBe(false);
		answer();
		expect(shared()).toBe(false);
		bot.shutdown();
		online();
		webSession();
		answer();
		expect(shared()).toBe(false);
		expect(read(STATE_FILE).online).toBe(false);
	});

	test("a session that came in while the bot left Steam stays out", async () => {
		const made = setup();
		const { bot, dropped, online, webSession } = made;
		const answer = holdCookies(made);
		bot.start();
		online();
		webSession();
		dropped();
		answer(); // offline now
		expect(shared()).toBe(false);
		online();
		webSession();
		dropped();
		await sleep(5);
		online();
		answer(); // from the sign-in before this one
		expect(shared()).toBe(false);
		bot.shutdown();
	});

	test("what a killed bot left is gone before the sign-in", () => {
		for (const name of [SESSION_FILE, `${SESSION_FILE}.tmp`]) {
			writeFileSync(at(name), JSON.stringify({ cookies: COOKIES }));
		}
		writeFileSync(at(STATE_FILE), JSON.stringify({ online: true }));
		const { bot, client } = setup();
		expect(client.logOns).toEqual([]);
		expect(readdirSync(dir)).toEqual([STATE_FILE]);
		expect(read(STATE_FILE).online).toBe(false);
		bot.shutdown();
	});

	test("another account: no session, and never online", () => {
		const { bot, events, online, webSession } = setup();
		bot.start();
		online("76561198000000002");
		webSession();
		expect(events.fatal[0]?.reason).toBe("wrong-steam-account");
		expect(shared()).toBe(false);
		expect(read(STATE_FILE)).toMatchObject({ online: false, steamId: null });
	});

	test("a folder on disk: an old session goes, nothing is written, one alert, the bot runs", () => {
		const disk = mkdtempSync(join(DISK, "session-share-"));
		try {
			writeFileSync(join(disk, SESSION_FILE), "{}");
			const { bot, events, online, webSession } = setup(disk);
			bot.start();
			online();
			webSession();
			expect(readdirSync(disk)).toEqual([]);
			expect(events.alerts).toEqual([
				{
					event: "session_share.folder_refused",
					fields: { reason: "not-in-memory" },
				},
			]);
			expect(events.ready).toBe(1);
			expect(events.fatal).toEqual([]);
			bot.shutdown();
			expect(readdirSync(disk)).toEqual([]);
		} finally {
			rmSync(disk, { force: true, recursive: true });
		}
	});

	test("a folder that is missing or open to other users is refused too", () => {
		chmodSync(dir, 0o755);
		const open = setup();
		const missing = setup(at("missing"));
		for (const { bot, online, webSession } of [open, missing]) {
			bot.start();
			online();
			webSession();
			bot.shutdown();
		}
		expect(readdirSync(dir)).toEqual([]);
		const reasons = [open, missing].map(({ events }) =>
			events.alerts.map(({ fields }) => fields.reason)
		);
		expect(reasons).toEqual([["open-to-other-users"], ["unreadable-ENOENT"]]);
	});

	test("no cookie in a log line or alert, also when a file cannot be written", () => {
		const { bot, events, online, raw, webSession } = setup();
		bot.start();
		online();
		webSession();
		mkdirSync(at(`${SESSION_FILE}.tmp`)); // the next write fails
		webSession(NEWER);
		expect(shared()).toBe(false);
		expect(bot.status.loggedOn).toBe(true);
		webSession(NEWER); // and the one after it works again
		expect(read(SESSION_FILE).cookies).toEqual(NEWER);
		bot.shutdown();
		const told = raw.join("") + JSON.stringify([events.alerts, events.fatal]);
		expect(told).toContain("could not write to the shared session folder");
		expect(told).not.toContain(dir);
		for (const cookie of [...COOKIES, ...NEWER]) {
			expect(told).not.toContain(cookie.split("=")[1] as string);
		}
	});
});

test("SESSION_SHARE_DIR must be absolute and apart from DATA_DIR", () => {
	const load = (share: string, data = "/data") =>
		loadConfig({ ...TOKEN_ONLY, DATA_DIR: data, SESSION_SHARE_DIR: share });
	for (const [share, data] of [
		["share", "/data"],
		["/data", "/data"],
		["/data/share", "/data/"],
		["/run/share", "/run/share/data"],
	] as const) {
		expect(() => load(share, data)).toThrow(ConfigError);
	}
	const { config, warnings } = load("/run/share");
	expect(config.SESSION_SHARE_DIR).toBe("/run/share");
	expect(warnings.join(" ")).toContain("SESSION_SHARE_DIR is on");
});
