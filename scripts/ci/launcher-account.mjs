// What happens to a signed-in player around the released Titan Launcher: a full
// server's kept seats (#3157), a PC with a wrong clock (#3158), a message that
// was not sent (#3154), an outage while they are in the queue (#3156), and with
// `ended` a session that was ended on another device (#3155). The runner has no
// account: the window's questions about the player and their queue get test
// answers (launcher-player.mjs), the rest is the released launcher's. The
// outage and the ended session are real: Windows' firewall cuts the launcher
// off, and titan.tf refuses a made-up session. Runs after launcher-shots.mjs in
// the open launcher, on a throwaway machine (.github/workflows/launcher-shots.yml).
import { execFileSync, spawn } from "node:child_process";

import { answerInWindow, answersOf, LOOK_NAMES } from "./launcher-player.mjs";

const APP = process.env.LAUNCHER;
const RULE = "titan-account-cut";
const CREDENTIAL = "session.tf.titan.desktop";
const COOKIE = "__Secure-hype.session_token";
const MINUTE_MS = 60_000;
/** How wrong the PC's clock is. */
const WRONG_MS = 10 * MINUTE_MS;
/** The launcher notices an outage, and its end, by itself. */
const NOTICE_MS = 240_000;
/** Long enough for several questions about the place, one every 5 s. */
const OUTAGE_MS = 45_000;
const LOST = ["You're offline.", "Can't reach titan.tf right now."];
const LINE = "A line that is not sent";
const QUICK_CONNECT = /^Quick connect/u;
const WAITED = /· (?<minutes>\d+):(?<seconds>\d\d)/u;

const powershell = (command) =>
	execFileSync("powershell", ["-NoProfile", "-Command", command], {
		encoding: "utf8",
	});
const cut = () =>
	powershell(
		`New-NetFirewallRule -DisplayName ${RULE} -Direction Outbound -Program '${APP}' -Action Block | Out-Null; Set-NetFirewallProfile -All -Enabled True`
	);
const mend = () => powershell(`Remove-NetFirewallRule -DisplayName ${RULE}`);

const ended = process.argv[2] === "ended";
if (ended) {
	restartWithSession();
	await new Promise((done) => setTimeout(done, 20_000));
}
const { expect, invoke, main, browser, open, prove, shoot, sleep } =
	await import("./launcher-page.mjs");

/** Puts a made-up session where the launcher keeps it, and starts it cut off. */
function restartWithSession() {
	execFileSync("taskkill", ["/IM", "titan-desktop.exe", "/F"]);
	const session = JSON.stringify({
		cookie: `${COOKIE}=made-up-for-a-test`,
		origin: "https://titan.tf",
	});
	powershell(`
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
using System.Text;
public static class Kept {
	[StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
	struct Credential {
		public uint Flags; public uint Type; public string TargetName; public string Comment;
		public System.Runtime.InteropServices.ComTypes.FILETIME LastWritten;
		public uint BlobSize; public IntPtr Blob; public uint Persist;
		public uint AttributeCount; public IntPtr Attributes; public string TargetAlias; public string UserName;
	}
	[DllImport("advapi32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
	static extern bool CredWriteW(ref Credential credential, uint flags);
	public static void Write(string target, string user, string secret) {
		byte[] bytes = Encoding.Unicode.GetBytes(secret);
		IntPtr blob = Marshal.AllocHGlobal(bytes.Length);
		Marshal.Copy(bytes, 0, blob, bytes.Length);
		Credential one = new Credential { Type = 1, TargetName = target, UserName = user, Blob = blob, BlobSize = (uint)bytes.Length, Persist = 3 };
		if (!CredWriteW(ref one, 0)) throw new System.ComponentModel.Win32Exception();
	}
}
'@
[Kept]::Write('${CREDENTIAL}', 'session', '${session}')`);
	cut();
	spawn(APP, { detached: true, stdio: "ignore" }).unref();
}

async function until(what, read, wait = 60_000) {
	const end = Date.now() + wait;
	while (Date.now() < end) {
		if (await read()) {
			return;
		}
		await sleep(500);
	}
	throw new Error(`did not happen: ${what}`);
}

/** What the window's test answers go by; it outlives a reload. */
const set = (test) =>
	main.evaluate((value) => {
		localStorage.setItem("titan-test", JSON.stringify(value));
	}, test);

/**
 * In the window, before its own scripts and over launcher-player.mjs's answers:
 * the queue, the seats and a line that can't be sent. `titan-test` says how;
 * while it is `cutOff` the questions go to Rust, which can't reach titan.tf.
 */
function answerTest(account) {
	const { fetch: told, rust } = window;
	const test = () => JSON.parse(localStorage.getItem("titan-test") ?? "{}");
	const reply = (body, state = "ok") =>
		Promise.resolve(
			new Response(JSON.stringify(body), {
				headers: {
					"content-type": "application/json",
					"Tauri-Response": state,
				},
			})
		);
	const site = (body) =>
		reply({
			body: JSON.stringify(body),
			cacheControl: "no-store",
			contentType: "application/json",
			date: new Date(Date.now() + (test().ahead ?? 0)).toUTCString(),
			requestId: null,
			retryAfter: null,
			status: 200,
		});
	/** titan.tf's own answers are from the same clock as the test's. */
	const late = async (response) => {
		if (response.headers.get("Tauri-Response") !== "ok") {
			return response;
		}
		const answer = await response.json();
		const date = Date.parse(answer.date) + test().ahead;
		return reply({
			...answer,
			date: Number.isNaN(date) ? null : new Date(date).toUTCString(),
		});
	};
	/** Every live server has only two seats left, both kept for members. */
	const fill = (servers, openAt) =>
		servers.map((server, index) => {
			const { state } = server;
			if (!(server.live && state)) {
				return server;
			}
			const free = { connecting: 0, locked: false, reserved: 2 };
			const players = index === openAt ? 1 : state.slots - 2;
			return { ...server, state: { ...state, ...free, players } };
		});
	window.asked = 0;
	window.servers = null;
	window.fetch = (input, init) => {
		const url = new URL(input?.url ?? input, location.href);
		const command = url.pathname.slice(1);
		const { ahead, cutOff, full, joinedAt, plus, real, withOpen } = test();
		if (url.hostname !== "ipc.localhost") {
			return told(input, init);
		}
		if (command === "get_account") {
			return real ? rust(input, init) : reply({ ...account, plus });
		}
		if (command === "chat_send") {
			return reply({ code: "HTTP", message: "Not sent, for a test" }, "error");
		}
		if (command === "list_servers" && full) {
			return rust(input, init).then(async (response) => {
				const servers = await response.json();
				const live = servers.findIndex((one) => one.live && one.state);
				window.servers = fill(servers, withOpen ? live : -1);
				return reply(window.servers);
			});
		}
		if (command === "site_api") {
			const { path } = JSON.parse(init.body);
			if (path.startsWith("/api/servers/queue")) {
				window.asked += 1;
				if (cutOff) {
					return rust(input, init);
				}
				return site({
					joinedAt,
					match: null,
					needed: 2,
					party: 1,
					state: "waiting",
					title: "Test playlist",
					waitingFor: "players",
				});
			}
			if (path.startsWith("/api/servers/party")) {
				return site({ invites: [], party: null });
			}
			if (ahead) {
				return told(input, init).then(late);
			}
		}
		return told(input, init);
	};
}

async function signIn() {
	const answers = answersOf(LOOK_NAMES[0]);
	await main.addInitScript(() => {
		window.rust = window.fetch.bind(window);
	});
	await main.addInitScript(answerInWindow, answers);
	await main.addInitScript(answerTest, answers.commands.get_account);
}

const text = () => main.evaluate(() => document.body.innerText);
const lost = async () => {
	const shown = await text();
	return LOST.some((words) => shown.includes(words));
};

/** Quick connect with a member's and with everybody's seats (#3157). */
async function seats() {
	const best = main
		.getByRole("region", { name: "Play" })
		.getByRole("button", { name: QUICK_CONNECT });
	const home = async (test) => {
		await set({ full: true, ...test });
		await open("home", "dark");
		await until("the servers", () => main.evaluate(() => window.servers));
		await sleep(3000);
		return (await best.count()) ? await best.innerText() : null;
	};
	const without = await home({ plus: false });
	await shoot("account-seats-without-plus");
	expect(without === null, "without Titan+ no server with only kept seats");
	const member = await home({ plus: true });
	expect(member !== null, `with Titan+ there is one: ${member}`);
	const other = await home({ plus: false, withOpen: true });
	await shoot("account-seats-open");
	expect(
		other?.includes(" 1 / "),
		`without Titan+ the one server open to everybody: ${other}`
	);
}

const bar = () => main.locator(".site-bars");
const waited = async () => {
	const { minutes, seconds } = WAITED.exec(await bar().innerText()).groups;
	return Number(minutes) * 60 + Number(seconds);
};

/** Opens Home for a player who has been in the queue for a minute. */
async function queue(ahead) {
	const joinedAt = new Date(Date.now() + ahead - MINUTE_MS).toISOString();
	await set({ ahead, joinedAt });
	await main.evaluate(() => localStorage.setItem("titan.queue.on", "1"));
	await open("home", "dark");
	await bar().getByText("In the queue for Test playlist").waitFor();
	await sleep(3000);
	return { ahead, joinedAt };
}

/** The wait is right with a clock that is behind or ahead (#3158). */
async function clocks() {
	for (const [name, ahead] of [
		["behind", WRONG_MS],
		["ahead", -WRONG_MS],
	]) {
		await queue(ahead);
		const seconds = await waited();
		await shoot(`account-clock-${name}`);
		expect(
			seconds >= 60 && seconds < 100,
			`with a clock 10 minutes ${name}, a minute in the queue shows ${seconds} s`
		);
	}
}

/** The bar stays through a real outage and goes on asking (#3156). */
async function outage() {
	const test = await queue(0);
	cut();
	await set({ ...test, cutOff: true });
	await until("the outage", lost, NOTICE_MS);
	const before = await main.evaluate(() => window.asked);
	await sleep(OUTAGE_MS);
	const asked = (await main.evaluate(() => window.asked)) - before;
	await shoot("account-outage");
	const still = (await lost()) ? await bar().innerText() : "";
	mend();
	expect(
		still.includes("In the queue for Test playlist") && asked >= 3,
		`in an outage the queue bar stays and asked ${asked} times in 45 s`
	);
	await set(test);
	await until("the end of the outage", async () => !(await lost()), NOTICE_MS);
	await sleep(6000);
	expect(
		(await waited()) > 60,
		"after it the place in the queue is still there"
	);
	await main.evaluate(() => localStorage.removeItem("titan.queue.on"));
}

const go = async (hash) => {
	await main.evaluate((next) => {
		location.hash = next;
	}, hash);
	await sleep(4000);
};

/** A line that was not sent goes at a sign-out elsewhere than in Chat (#3154). */
async function unsent() {
	await set({});
	await open("chat", "dark");
	const start = main.getByRole("button", { name: "Start chatting" });
	if (await start.isVisible()) {
		await start.click();
		await sleep(3000);
	}
	const retry = main.getByRole("button", { name: "Not sent. Retry" });
	await main.getByRole("textbox", { name: "Message" }).fill(LINE);
	await main.getByRole("button", { name: "Send message" }).click();
	await retry.waitFor({ timeout: 20_000 });
	await go("home");
	await go("chat");
	await shoot("account-unsent-before");
	expect((await retry.count()) === 1, "a line that was not sent stays in Chat");
	await go("home");
	await invoke("sign_out");
	await go("chat");
	await shoot("account-unsent-after");
	expect(
		(await retry.count()) === 0 && !(await text()).includes(LINE),
		"after a sign-out outside Chat it is gone"
	);
}

const kept = () => powershell("cmdkey /list").includes(CREDENTIAL);
const sitePage = () =>
	browser
		.contexts()
		.flatMap((context) => context.pages())
		.find((page) => new URL(page.url()).hostname === "titan.tf");

/** titan.tf refuses the session: the page in the window forgets it too (#3155). */
async function endedElsewhere() {
	const refused = await invoke("get_account").then(
		() => null,
		(error) => String(error)
	);
	expect(refused && kept(), "cut off, the launcher holds the made-up session");
	await set({});
	await signIn();
	await open("home", "dark");
	mend();
	await until("the connection", async () => !(await lost()), NOTICE_MS);
	await main.evaluate(() => {
		location.hash = "site/servers";
	});
	await until("the titan.tf page", () => Boolean(sitePage()));
	await sleep(9000);
	const old = sitePage();
	await old.evaluate(() => {
		window.fromBefore = true;
	});
	const cookies = async (page) => {
		const cdp = await page.context().newCDPSession(page);
		const { cookies: all } = await cdp.send("Network.getCookies", {
			urls: ["https://titan.tf/"],
		});
		return all.some(({ name }) => name === COOKIE);
	};
	const cdp = await old.context().newCDPSession(old);
	await cdp.send("Network.setCookie", {
		domain: "titan.tf",
		httpOnly: true,
		name: COOKIE,
		path: "/",
		secure: true,
		value: "made-up-for-a-test",
	});
	expect((await cookies(old)) && kept(), "the titan.tf page has a session too");
	await set({ real: true });
	expect(
		(await invoke("get_account")) === null,
		"titan.tf refuses the session"
	);
	await sleep(15_000);
	await shoot("account-ended");
	expect(!kept(), "the launcher's session is gone from Windows");
	const now = sitePage();
	expect(
		!(
			now &&
			((await now.evaluate(() => window.fromBefore)) || (await cookies(now)))
		),
		`the titan.tf page with the old session is gone (${now ? "a signed-out one is there" : "none is open"})`
	);
}

await prove(ended ? "account-ended" : "account", async () => {
	if (ended) {
		await endedElsewhere();
		return;
	}
	await signIn();
	await seats();
	await clocks();
	await unsent();
	await outage();
});
