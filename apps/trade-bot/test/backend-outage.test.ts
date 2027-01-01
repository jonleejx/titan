// A site release, as the bot sees it (#6361): the server behind the backend's
// name is replaced. Real servers and real connections on this machine. The
// three ways to miss the new server are kept apart: a kept connection to the
// old one, the old one's address, and a question asked while there was none.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { listen, serve, spawn } from "bun";

import { BackendClient, BackendError } from "../src/backend";
import { sleep } from "../src/backoff";
import { BotMonitor } from "../src/monitor";
import { SECRETS } from "./env-fixtures";
import { captureLogger } from "./fixtures";

const NOTHING_TO_PAY = { payout: null, reservedAssetIds: [] };
const DNS_SECONDS = /\bBUN_CONFIG_DNS_TIME_TO_LIVE_SECONDS=(\d+)/;

/** A client that notes the nonce and the time of every try. */
function makeClient(port: number, timeoutMs: number) {
	const tries: { nonce: string | null; timestamp: string | null }[] = [];
	const client = new BackendClient({
		baseUrl: `http://127.0.0.1:${port}`,
		fetch: ((url: string, init: RequestInit) => {
			const headers = new Headers(init.headers);
			tries.push({
				nonce: headers.get("x-bot-nonce"),
				timestamp: headers.get("x-bot-timestamp"),
			});
			return fetch(url, init);
		}) as unknown as typeof fetch,
		hmacSecret: SECRETS.BOT_HMAC_SECRET,
		timeoutMs,
		token: SECRETS.BOT_API_TOKEN,
	});
	return { client, tries };
}

const failure = (asked: Promise<unknown>) =>
	asked.then(
		() => null,
		(error: BackendError) => error
	);

/** Answers JSON on every path. */
const startServer = (port: number, answer: unknown) =>
	serve({
		fetch: () => Response.json(answer),
		hostname: "127.0.0.1",
		port,
	});

/** A port that nobody listens on now. */
async function freePort(): Promise<number> {
	const server = startServer(0, null);
	const port = server.port ?? 0;
	await server.stop(true);
	return port;
}

describe("a kept connection whose server is gone", () => {
	/** Answers the first question of a connection, and nothing after it. */
	function startForgetful() {
		const body = JSON.stringify(NOTHING_TO_PAY);
		const answered = new Set<unknown>();
		const server = listen({
			hostname: "127.0.0.1",
			port: 0,
			socket: {
				data(socket, chunk) {
					if (answered.has(socket) || !String(chunk).includes('"items"')) {
						return;
					}
					answered.add(socket);
					socket.write(
						`HTTP/1.1 200 OK\r\ncontent-type: application/json\r\ncontent-length: ${body.length}\r\n\r\n${body}`
					);
				},
			},
		});
		return { answered, server };
	}

	test("silences a plain fetch, and not the bot", async () => {
		const { answered, server } = startForgetful();
		try {
			const plain = async () => {
				const res = await fetch(`http://127.0.0.1:${server.port}/`, {
					body: '{"items":true}',
					method: "POST",
					signal: AbortSignal.timeout(700),
				});
				return res.text();
			};
			await plain();
			const second = await plain().catch((error: Error) => error.name);
			expect(second).toBe("TimeoutError");

			answered.clear();
			const { client, tries } = makeClient(server.port, 2000);
			expect(await client.claimPayout()).toEqual(NOTHING_TO_PAY);
			expect(await client.claimPayout()).toEqual(NOTHING_TO_PAY);
			expect(answered.size).toBe(2);
			expect(tries).toHaveLength(2);
		} finally {
			server.stop(true);
		}
	});
});

// Linux and Windows have all of 127.0.0.0/8; macOS has only 127.0.0.1.
describe.skipIf(process.platform === "darwin")("the old address", () => {
	const shipped = DNS_SECONDS.exec(
		readFileSync(join(import.meta.dir, "../Dockerfile"), "utf8")
	)?.[1];

	/** What one question ends with when Bun remembers these addresses. */
	async function askWith(
		port: number,
		addresses: string[],
		keepSeconds: string | undefined
	): Promise<string> {
		const child = spawn(
			[
				process.execPath,
				join(import.meta.dir, "old-address.ts"),
				String(port),
				...addresses,
			],
			{
				env: {
					...process.env,
					BUN_CONFIG_DNS_TIME_TO_LIVE_SECONDS: keepSeconds,
					// Bun looks at the second one only when the first is set.
					BUN_FEATURE_FLAG_INTERNAL_FOR_TESTING: "1",
					BUN_GARBAGE_COLLECTOR_LEVEL: "0",
					HTTP_PROXY: undefined,
					http_proxy: undefined,
				},
				stderr: "pipe",
				stdout: "pipe",
			}
		);
		const [out, err] = await Promise.all([
			new Response(child.stdout).text(),
			new Response(child.stderr).text(),
			child.exited,
		]);
		return out || err;
	}

	test("stays in use with Bun's default, and not with the image's setting", async () => {
		const live = startServer(0, NOTHING_TO_PAY);
		const port = live.port ?? 0;
		// Takes connections and never answers. Nobody listens on 127.0.0.3.
		const silent = listen({
			hostname: "127.0.0.2",
			port,
			socket: { data: () => undefined },
		});
		try {
			expect(shipped).toBeDefined();
			const [silentKept, goneKept, bothKept, silentNow, goneNow] =
				await Promise.all([
					askWith(port, ["127.0.0.2"], undefined),
					askWith(port, ["127.0.0.3"], undefined),
					askWith(port, ["127.0.0.3", "127.0.0.1"], undefined),
					askWith(port, ["127.0.0.2"], shipped),
					askWith(port, ["127.0.0.3"], shipped),
				]);
			// The two errors of a release: a time-out and "unable to connect".
			expect(silentKept).toBe("TimeoutError");
			expect(goneKept).toBe("ECONNREFUSED");
			// Two servers behind one name: the one that is there is used.
			expect(bothKept).toBe("answered");
			expect(silentNow).toBe("answered");
			expect(goneNow).toBe("answered");
		} finally {
			silent.stop(true);
			await live.stop(true);
		}
	}, 30_000);
});

describe("a question asked while no server was there", () => {
	test("a GET is asked once more, signed again, and reaches the new server", async () => {
		const port = await freePort();
		const { client, tries } = makeClient(port, 6000);
		const asked = client.unfulfilled();
		await sleep(200);
		const server = startServer(port, { orders: [] });
		try {
			expect(await asked).toEqual([]);
		} finally {
			await server.stop(true);
		}
		expect(tries).toHaveLength(2);
		expect(tries[1]?.nonce).not.toBe(tries[0]?.nonce);
		expect(Number(tries[1]?.timestamp)).toBeGreaterThan(
			Number(tries[0]?.timestamp)
		);
	});

	test("a silent server costs a GET only a part of its time", async () => {
		let questions = 0;
		const server = serve({
			fetch: () => {
				questions += 1;
				return questions === 1
					? new Promise<Response>(() => undefined)
					: Response.json({ orders: [] });
			},
			hostname: "127.0.0.1",
			port: 0,
		});
		try {
			const { client } = makeClient(server.port ?? 0, 3000);
			expect(await client.unfulfilled()).toEqual([]);
			expect(questions).toBe(2);
		} finally {
			await server.stop(true);
		}
	});

	test("a POST is sent once, and the caller hears that it may ask again", async () => {
		const { client, tries } = makeClient(await freePort(), 2000);
		const error = await failure(client.claimPayout());
		expect(error).toBeInstanceOf(BackendError);
		expect(error).toMatchObject({ code: "NETWORK", retryable: true });
		expect(tries).toHaveLength(1);
	});

	test("an answer that is cut off is no answer", async () => {
		const client = new BackendClient({
			baseUrl: "https://hype.example.com",
			fetch: (() =>
				Promise.resolve(
					new Response(
						new ReadableStream({
							start: (controller) => controller.error(new Error("cut off")),
						})
					)
				)) as unknown as typeof fetch,
			hmacSecret: SECRETS.BOT_HMAC_SECRET,
			token: SECRETS.BOT_API_TOKEN,
		});
		const error = await failure(client.claimPayout());
		expect(error).toMatchObject({ code: "NETWORK", status: 0 });
	});
});

describe("heartbeat during a release", () => {
	const gone = () => new BackendError(0, "NETWORK", "backend unreachable: X");

	/** Each heartbeat ends with the next of `ends` (null = answered). */
	function makeMonitor(ends: (() => BackendError | null)[]) {
		const { lines, logger } = captureLogger();
		const waits: (number | undefined)[] = [];
		const state = { lost: 0, onWait: () => Promise.resolve() };
		const monitor = new BotMonitor({
			alert: () => undefined,
			backend: {
				heartbeat: (_input, timeoutMs) => {
					const error = ends[waits.length]?.() ?? null;
					waits.push(timeoutMs);
					return error
						? Promise.reject(error)
						: Promise.resolve({ leaseTtlMs: 90_000 });
				},
				releaseLease: () => Promise.resolve(),
			},
			countKeys: () => Promise.resolve(1),
			hardCap: 100,
			healthy: () => true,
			logger,
			onLeaseLost: () => {
				state.lost += 1;
			},
			sleep: () => state.onWait(),
			softCap: 50,
			status: {
				inventoryPaused: false,
				lastPollSuccessAt: null,
				loggedOn: true,
				pollFailures: 0,
				shuttingDown: false,
				startedAt: 0,
				webSessionAt: 1,
			},
		});
		const messages = () => lines.map((line) => line.msg);
		return { messages, monitor, state, waits };
	}

	test("is sent again in the same round until it is answered", async () => {
		const { messages, monitor, state, waits } = makeMonitor([gone, gone]);
		await monitor.tick();
		// The first try gives up early; a slow server still gets 15 s.
		expect(waits).toEqual([5000, 15_000, 15_000]);
		expect(state.lost).toBe(0);
		expect(messages()).toEqual(["heartbeat answered after more than one try"]);
	});

	test("a round without any answer ends, and does not stop the bot", async () => {
		const { messages, monitor, state, waits } = makeMonitor(
			Array.from({ length: 50 }, () => gone)
		);
		await monitor.tick();
		expect(waits).toHaveLength(12);
		expect(state.lost).toBe(0);
		expect(messages()).toEqual(["heartbeat failed"]);
	});

	test("the server's no is final: a held lease stops the bot, a 503 waits for the next round", async () => {
		const held = makeMonitor([
			gone,
			() => new BackendError(409, "LEASE_HELD", "held"),
		]);
		await held.monitor.tick();
		expect(held.waits).toHaveLength(2);
		expect(held.state.lost).toBe(1);

		const off = makeMonitor([() => new BackendError(503, "OFF", "off")]);
		await off.monitor.tick();
		expect(off.waits).toHaveLength(1);
		expect(off.state.lost).toBe(0);
	});

	test("none follows once the lease is given back", async () => {
		const { messages, monitor, state, waits } = makeMonitor([gone]);
		state.onWait = () => monitor.release();
		await monitor.tick();
		expect(waits).toHaveLength(1);
		expect(messages()).toEqual([]);
	});
});
