// Alchemy's notices (/api/webhooks/alchemy) through the real app: only a fresh
// and correct signature gets in, and a notice alone changes nothing. What a
// read at Alchemy does to a purchase: services/servers/sponsored/shop.
//   cd apps/server && bun test src/routes/webhooks.routes.test.ts
import {
	afterAll,
	beforeAll,
	beforeEach,
	describe,
	expect,
	test,
} from "bun:test";
import { createHmac } from "node:crypto";

import {
	clearTestDatabase,
	resetTestDatabase,
	SERVER_TEST_DB_URL,
} from "../testing/db";

process.env.DATABASE_URL = SERVER_TEST_DB_URL;
process.env.JOBS_ENABLED = "false";

const { mongoose, ServerPurchaseModel } = await import("@hype/db");
const { createApp } = await import("../app");
const { ENV } = await import("../env.server");

const app = createApp();
const PATH = "/api/webhooks/alchemy";
const SECRET = "alchemy-webhook-test-secret-0123456789abcdef";
const SERVER_ID = "0123456789abcdef01234567";
const ORIGIN = new URL(ENV.BETTER_AUTH_URL).origin;

const SETTINGS: Record<string, string> = {
	ALCHEMY_API_URL: "https://alchemy.invalid",
	ALCHEMY_SHOP_API_KEY: "fake-shop-key-123",
	ALCHEMY_WEBHOOK_SECRET: SECRET,
};
const oldEnv = new Map(
	Object.keys(SETTINGS).map((key) => [key, process.env[key]])
);
const realFetch = globalThis.fetch;
/** Calls to Alchemy; it never answers in this file. */
let calls = 0;

const nowSeconds = () => Math.floor(Date.now() / 1000);
const sign = (body: string, at = nowSeconds(), secret = SECRET) =>
	`t=${at},v1=${createHmac("sha256", secret).update(`${at}.${body}`).digest("hex")}`;

const noticeOf = (over: Record<string, unknown> = {}) =>
	JSON.stringify({
		event: "billing.paid",
		id: "65f000000000000000000001",
		occurredAt: new Date().toISOString(),
		server: { id: SERVER_ID },
		test: false,
		version: 1,
		...over,
	});

interface SendOptions {
	headers?: Record<string, string>;
	/** Null: no signature header. Default: the right one for the body. */
	signature?: string | null;
}

function send(
	body: string,
	{ headers, signature = sign(body) }: SendOptions = {}
) {
	return app.request(PATH, {
		body,
		headers: {
			"content-type": "application/json",
			...(signature === null ? {} : { "x-alchemy-signature": signature }),
			...headers,
		},
		method: "POST",
	});
}

const statusOf = async (res: Response) =>
	((await res.json()) as { status?: string }).status;

const addPurchase = () =>
	ServerPurchaseModel.create({
		alchemyId: SERVER_ID,
		monthlyCents: 2000,
		name: "My server",
		payment: "unpaid",
		placeId: "malaysiawest",
		placeName: "Kuala Lumpur, Malaysia",
		requestKey: crypto.randomUUID(),
		sizeId: "standard",
		sizeName: "Standard",
		templateId: new mongoose.Types.ObjectId(),
		userId: new mongoose.Types.ObjectId(),
	});

beforeAll(async () => {
	await resetTestDatabase();
	globalThis.fetch = Object.assign(
		(input: Parameters<typeof fetch>[0], init?: RequestInit) => {
			const url = input instanceof Request ? input.url : String(input);
			if (!url.startsWith("https://alchemy.invalid/")) {
				return realFetch(input, init);
			}
			calls += 1;
			return Promise.reject(new TypeError("no answer"));
		},
		{ preconnect: realFetch.preconnect }
	);
}, 120_000);

beforeEach(async () => {
	Object.assign(process.env, SETTINGS);
	calls = 0;
	await ServerPurchaseModel.deleteMany({});
});

afterAll(async () => {
	globalThis.fetch = realFetch;
	for (const [key, value] of oldEnv) {
		if (value === undefined) {
			delete process.env[key];
		} else {
			process.env[key] = value;
		}
	}
	await clearTestDatabase();
	await mongoose.disconnect();
});

describe("who gets in", () => {
	test("no signature, a wrong one and an old one are refused, and nothing is read", async () => {
		await addPurchase();
		const body = noticeOf();
		for (const signature of [
			null,
			"",
			"v1=",
			`t=${nowSeconds()},v1=`,
			sign(body, nowSeconds(), `${SECRET}x`),
			sign(body, nowSeconds() - 3600),
			sign(body, nowSeconds() + 3600),
			sign(noticeOf({ id: "another" })),
		]) {
			// biome-ignore lint/performance/noAwaitInLoops: one request at a time
			const res = await send(body, { signature });
			expect(res.status, String(signature)).toBe(401);
		}
		expect(calls).toBe(0);
	});

	test("without a secret every request is refused", async () => {
		const body = noticeOf({ test: true });
		for (const secret of ["", "   "]) {
			process.env.ALCHEMY_WEBHOOK_SECRET = secret;
			// biome-ignore lint/performance/noAwaitInLoops: the environment is shared
			const res = await send(body, {
				signature: sign(body, nowSeconds(), secret),
			});
			expect(res.status).toBe(401);
		}
	});

	test("a cookie or a trusted origin is no substitute", async () => {
		const cookie = "hype.session_token=x";
		const own = await send(noticeOf(), {
			headers: { cookie, origin: ORIGIN },
			signature: null,
		});
		expect(own.status).toBe(401);
		const other = await send(noticeOf(), {
			headers: { cookie, origin: "https://evil.example" },
		});
		expect(other.status).toBe(403);
	});
});

describe("what a notice does", () => {
	test("a test notice is answered and nothing is read", async () => {
		const res = await send(
			noticeOf({ server: { id: "0".repeat(24) }, test: true })
		);
		expect(res.status).toBe(200);
		expect(await statusOf(res)).toBe("test");
		expect(calls).toBe(0);
	});

	test("a server nobody bought here is fine, and nothing is read", async () => {
		const res = await send(noticeOf());
		expect(res.status).toBe(200);
		expect(await statusOf(res)).toBe("unknown");
		expect(calls).toBe(0);
	});

	test("a reference that is not ours is no error", async () => {
		const res = await send(
			noticeOf({ server: { externalRef: "not-an-id", id: SERVER_ID } })
		);
		expect(res.status).toBe(200);
		expect(await statusOf(res)).toBe("unknown");
	});

	test("says it was paid, but Alchemy cannot be read: sent again, nothing changed", async () => {
		const { _id } = await addPurchase();
		const res = await send(
			noticeOf({ server: { externalRef: String(_id), id: SERVER_ID } })
		);
		expect(res.status).toBe(503);
		expect(calls).toBeGreaterThan(0);
		const row = await ServerPurchaseModel.findById(_id).lean();
		expect(row?.payment).toBe("unpaid");
		expect(row?.paidUntil).toBeNull();
	});

	test("a body that is no notice is refused", async () => {
		for (const body of ["not json", "[]", "{}", '{"server":{"id":7}}']) {
			// biome-ignore lint/performance/noAwaitInLoops: one request at a time
			expect((await send(body)).status, body).toBe(400);
		}
	});
});
