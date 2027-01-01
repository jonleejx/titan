// Signing in again: no web session after going online (#6585), and a refused
// refresh token while the store already has another one (#6586).
import {
	afterEach,
	beforeEach,
	describe,
	expect,
	jest,
	mock,
	spyOn,
	test,
} from "bun:test";

import { evaluateHealth } from "../src/health";
import { SECRETS } from "./env-fixtures";
import { BOT, makeBot } from "./fake-steam-bot";

const MINUTE = 60_000;
/** The first pause, with the jitter at its longest. */
const PAUSE = 10_000;
/** From the log-off to the new sign-in. */
const LOG_OFF = 5000;
const COOKIES = ["sessionid=abcdef0123456789"];

beforeEach(() => {
	jest.useFakeTimers();
	spyOn(Math, "random").mockReturnValue(1);
});

afterEach(() => {
	mock.restore();
	jest.useRealTimers();
});

/** A bot whose client logs off like steam-user: done after 4 s at the latest. */
function setup(env?: Record<string, string>) {
	const made = makeBot(env);
	const { bot, client } = made;
	const calls: string[] = [];
	const logOn = client.logOn.bind(client);
	client.logOn = (details) => {
		// steam-user throws "Already logged on" here
		calls.push(client.steamID ? "logOn while online" : "logOn");
		logOn(details);
	};
	client.logOff = () => {
		calls.push("logOff");
		setTimeout(() => {
			client.emit("disconnected", 0, "Logged off");
			client.steamID = null;
		}, 4000);
	};
	const online = () => {
		client.steamID = { getSteamID64: () => BOT };
		client.emit("loggedOn");
	};
	const dropped = () => {
		client.emit("disconnected", 3, "NoConnection");
		client.steamID = null;
	};
	const refuse = (eresult: number) => {
		client.emit("error", Object.assign(new Error("refused"), { eresult }));
		client.steamID = null;
	};
	const webSession = () => client.emit("webSession", "sid", COOKIES);
	bot.start();
	return { ...made, calls, dropped, online, refuse, webSession };
}

describe("online without a web session", () => {
	test("after a minute and the usual pause: a clean log-off, then a new sign-in", () => {
		const { bot, calls, events, online } = setup();
		online();
		jest.advanceTimersByTime(MINUTE + PAUSE - 1);
		expect(calls).toEqual(["logOn"]);
		jest.advanceTimersByTime(1);
		expect(calls).toEqual(["logOn", "logOff"]);
		expect(bot.status.loggedOn).toBe(false);
		jest.advanceTimersByTime(LOG_OFF);
		expect(calls).toEqual(["logOn", "logOff", "logOn"]);
		expect(events.fatal).toEqual([]);
		bot.shutdown();
	});

	test("cookies the trade offer manager refuses are no web session", () => {
		const { bot, calls, manager, online, webSession } = setup();
		manager.setCookies = (_cookies, cb) => cb(new Error("no access token"));
		online();
		webSession();
		jest.advanceTimersByTime(MINUTE + PAUSE);
		expect(calls).toEqual(["logOn", "logOff"]);
		bot.shutdown();
	});

	test("the pauses grow until a web session comes, and nobody else is blamed", () => {
		const { bot, calls, events, online, webSession } = setup();
		for (const pause of [PAUSE, 2 * PAUSE, 4 * PAUSE, 8 * PAUSE]) {
			online();
			calls.length = 0;
			jest.advanceTimersByTime(MINUTE + pause - 1);
			expect(calls).toEqual([]);
			jest.advanceTimersByTime(1);
			expect(calls).toEqual(["logOff"]);
			jest.advanceTimersByTime(LOG_OFF);
			expect(calls).toEqual(["logOff", "logOn"]);
		}
		expect(events.fatal).toEqual([]);
		online();
		webSession();
		online(); // a reconnect: short pauses again
		calls.length = 0;
		jest.advanceTimersByTime(MINUTE + PAUSE);
		expect(calls).toEqual(["logOff"]);
		bot.shutdown();
	});

	test("a web session in time, or during the pause: no new sign-in", () => {
		for (const wait of [1000, MINUTE + PAUSE / 2]) {
			const { bot, calls, online, webSession } = setup();
			online();
			jest.advanceTimersByTime(wait);
			webSession();
			jest.advanceTimersByTime(10 * MINUTE);
			expect(calls).toEqual(["logOn"]);
			bot.shutdown();
		}
	});

	test("a web session that comes during the log-off does not stop the sign-in", () => {
		const { bot, calls, online, webSession } = setup();
		online();
		jest.advanceTimersByTime(MINUTE + PAUSE);
		webSession();
		jest.advanceTimersByTime(LOG_OFF);
		expect(calls).toEqual(["logOn", "logOff", "logOn"]);
		bot.shutdown();
	});

	test("a lost connection ends the wait: steam-user reconnects by itself", () => {
		for (const wait of [1000, MINUTE + PAUSE / 2]) {
			const { bot, calls, dropped, online } = setup();
			online();
			jest.advanceTimersByTime(wait);
			dropped();
			jest.advanceTimersByTime(10 * MINUTE);
			expect(calls).toEqual(["logOn"]);
			bot.shutdown();
		}
	});

	test("a stopped bot does not sign in again", () => {
		for (const wait of [1000, MINUTE + PAUSE / 2, MINUTE + PAUSE]) {
			const { bot, calls, online } = setup();
			online();
			jest.advanceTimersByTime(wait);
			bot.shutdown();
			jest.advanceTimersByTime(10 * MINUTE);
			expect(calls.filter((c) => c !== "logOff")).toEqual(["logOn"]);
		}
	});

	test("an error during the pause keeps its own, longer wait", () => {
		const { bot, calls, online, refuse } = setup();
		online();
		jest.advanceTimersByTime(MINUTE + PAUSE / 2);
		refuse(84); // RateLimitExceeded: at least 10 minutes
		jest.advanceTimersByTime(10 * MINUTE);
		expect(calls).toEqual(["logOn"]);
		jest.advanceTimersByTime(10 * MINUTE);
		expect(calls).toEqual(["logOn", "logOn"]);
		bot.shutdown();
	});

	test("the health check says so, also when an earlier sign-in had one", () => {
		const { bot, dropped, online, webSession } = setup();
		const healthy = () =>
			evaluateHealth(bot.status, 30_000, bot.status.startedAt).ok;
		online();
		expect(healthy()).toBe(false);
		webSession();
		expect(healthy()).toBe(true);
		dropped();
		online();
		expect(healthy()).toBe(false);
		webSession();
		expect(healthy()).toBe(true);
		bot.shutdown();
	});
});

describe("a refused token while the store has another one", () => {
	const EXPIRED = 27;
	const NEWER = { refreshToken: "newer-token-value" };

	test("the newer one is kept and used; refused too, the bot stops", () => {
		const { client, events, refuse, token } = setup();
		client.emit("refreshToken", NEWER.refreshToken);
		refuse(EXPIRED);
		expect(token()).toBe(NEWER.refreshToken);
		expect(events.fatal).toEqual([]);
		jest.advanceTimersByTime(5000);
		expect(client.logOns).toEqual([
			{ refreshToken: "refresh-token-value" },
			NEWER,
		]);
		refuse(EXPIRED);
		expect(token()).toBeNull();
		expect(events.fatal.map((f) => f.reason)).toEqual([
			"refresh-token-rejected",
		]);
		jest.advanceTimersByTime(60 * MINUTE);
		expect(client.logOns).toHaveLength(2);
	});

	test("with a password it is still the newer token first", () => {
		const { bot, client, refuse, token } = setup({
			STEAM_PASSWORD: SECRETS.STEAM_PASSWORD,
			STEAM_SHARED_SECRET: SECRETS.STEAM_SHARED_SECRET,
		});
		client.emit("refreshToken", NEWER.refreshToken);
		refuse(EXPIRED);
		jest.advanceTimersByTime(5000);
		expect(client.logOns.at(-1)).toEqual(NEWER);
		refuse(EXPIRED);
		expect(token()).toBeNull();
		jest.advanceTimersByTime(10_000);
		expect(client.logOns).toHaveLength(3);
		expect(client.logOns.at(-1)).toMatchObject({ accountName: "hypebot" });
		bot.shutdown();
	});
});
