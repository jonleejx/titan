// The shop's side of Alchemy (titantf/titan#672) against a fake one: what is
// sent, what each refusal means, and which messages are believed.
import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { createHmac } from "node:crypto";

import { panelCode } from "../../hosts/client";
import {
	deleteUnpaid,
	endRenewal,
	findShopServer,
	openCheckout,
	readShopServer,
	reopenCheckout,
	resumeRenewal,
	shopProblem,
	verifyAlchemySignature,
} from "./alchemy";

const ID = "0123456789abcdef01234567";
const REF = "aaaaaaaaaaaaaaaaaaaaaaaa";
const SECRET = "whsec_fake";
const SETTINGS = {
	ALCHEMY_API_KEY: "fake-live-key",
	ALCHEMY_API_URL: "https://panel.example",
	ALCHEMY_SHOP_API_KEY: "fake-shop-key",
	ALCHEMY_TEST_API_KEY: "fake-test-key",
	ALCHEMY_WEBHOOK_SECRET: SECRET,
	SPONSORED_SALES: "on",
};
const INPUT = {
	cancelUrl: "https://site.example/back",
	email: "buyer@example.com",
	location: "fsn1",
	name: "My server",
	planId: "spark",
	ref: REF,
	successUrl: "https://site.example/done",
	variables: { MAX_PLAYERS: "32" },
};

interface Call {
	body: unknown;
	headers: Headers;
	method: string;
	url: string;
}

const realFetch = globalThis.fetch;
const oldEnv = new Map(
	Object.keys(SETTINGS).map((key) => [key, process.env[key]])
);
let calls: Call[] = [];
let answer: (call: Call) => Response;

const refuse = (status: number, code: string) =>
	Response.json({ error: { code, message: code } }, { status });
/** "METHOD /path" of every call. */
const paths = () =>
	calls.map((c) => `${c.method} ${c.url.replace("https://panel.example", "")}`);

beforeEach(() => {
	Object.assign(process.env, SETTINGS);
	calls = [];
	answer = () => refuse(404, "not_found");
	globalThis.fetch = Object.assign(
		(input: Parameters<typeof fetch>[0], init?: RequestInit) => {
			const call: Call = {
				body: typeof init?.body === "string" ? JSON.parse(init.body) : null,
				headers: new Headers(init?.headers),
				method: init?.method ?? "GET",
				url: String(input),
			};
			calls.push(call);
			try {
				return Promise.resolve(answer(call));
			} catch (error) {
				return Promise.reject(error);
			}
		},
		{ preconnect: realFetch.preconnect }
	);
});
afterAll(() => {
	globalThis.fetch = realFetch;
	for (const [key, value] of oldEnv) {
		if (value === undefined) {
			delete process.env[key];
		} else {
			process.env[key] = value;
		}
	}
});

describe("whether the shop is open", () => {
	test("needs every setting", () => {
		expect(shopProblem(SETTINGS)).toBeNull();
		for (const key of [
			"SPONSORED_SALES",
			"ALCHEMY_API_URL",
			"ALCHEMY_SHOP_API_KEY",
			"ALCHEMY_WEBHOOK_SECRET",
		]) {
			expect(shopProblem({ ...SETTINGS, [key]: undefined })).toContain(key);
		}
		expect(
			shopProblem({ ...SETTINGS, ALCHEMY_SHOP_API_KEY: "fake-live-key" })
		).toContain("its own key");
	});

	test("closed sells nothing, and bought servers keep working", async () => {
		process.env.SPONSORED_SALES = "off";
		await expect(openCheckout(INPUT)).rejects.toMatchObject({
			code: "SHOP_CLOSED",
			status: 409,
		});
		expect(calls).toHaveLength(0);
		answer = () => Response.json({ id: ID, status: "active" });
		expect(await readShopServer(ID)).toMatchObject({ status: "active" });
	});
});

describe("opening a checkout", () => {
	test("sends the purchase once, under its own name", async () => {
		const server = { id: ID, status: "pending_payment" };
		answer = () =>
			Response.json(
				{ checkoutUrl: "https://pay.example/1", server },
				{ status: 201 }
			);
		expect(await openCheckout(INPUT)).toEqual({
			checkoutUrl: "https://pay.example/1",
			server,
		});
		expect(paths()).toEqual(["POST /api/partner/servers"]);
		expect(calls[0]?.headers.get("authorization")).toBe("Bearer fake-shop-key");
		expect(calls[0]?.headers.get("idempotency-key")).toBe(`titan-${REF}`);
		// Alchemy refuses a body with any other field.
		expect(calls[0]?.body).toEqual({
			cancelUrl: INPUT.cancelUrl,
			customerEmail: INPUT.email,
			externalRef: REF,
			gameId: "tf2",
			location: "fsn1",
			name: "My server",
			planId: "spark",
			successUrl: INPUT.successUrl,
			variables: { MAX_PLAYERS: "32" },
		});
	});

	test("says why it did not work", async () => {
		const cases: [number, string, string][] = [
			[409, "capacity_unavailable", "SHOP_SOLD_OUT"],
			[409, "sale_paused", "SHOP_SOLD_OUT"],
			[400, "plan_not_sellable", "SHOP_SOLD_OUT"],
			[503, "starts_paused", "SHOP_PAUSED"],
			[403, "forbidden", "SHOP_PAUSED"],
			[402, "payment_required", "SHOP_PAUSED"],
			[502, "checkout_failed", "SHOP_BUSY"],
			[409, "action_in_progress", "SHOP_BUSY"],
			[429, "rate_limited", "SHOP_BUSY"],
			[500, "internal", "SHOP_BUSY"],
		];
		for (const [status, said, code] of cases) {
			answer = () => refuse(status, said);
			// biome-ignore lint/performance/noAwaitInLoops: one answer at a time
			await expect(openCheckout(INPUT)).rejects.toMatchObject({ code });
		}
	});

	test("sends nobody to an address that is not a web page", async () => {
		for (const checkoutUrl of [
			"javascript:alert(1)",
			"http://pay.example/1",
			"/pay/1",
		]) {
			answer = () =>
				Response.json({
					checkoutUrl,
					server: { id: ID, status: "pending_payment" },
				});
			// biome-ignore lint/performance/noAwaitInLoops: one answer at a time
			await expect(openCheckout(INPUT)).rejects.toMatchObject({
				code: "SHOP_BUSY",
			});
			await expect(reopenCheckout(ID, REF)).rejects.toMatchObject({
				code: "SHOP_BUSY",
			});
		}
	});

	test("a lost answer is not a refusal", async () => {
		answer = () => {
			throw new TypeError("connection lost");
		};
		await expect(openCheckout(INPUT)).rejects.toMatchObject({
			code: "SHOP_BUSY",
			status: 503,
		});
	});
});

describe("a payment page again", () => {
	const reopen = () =>
		reopenCheckout(ID, REF).then(
			(url) => url,
			(error: { code?: string }) => error.code
		);

	test("is the server's own, and null when nothing is left to pay", async () => {
		answer = () => Response.json({ checkoutUrl: "https://pay.example/new" });
		expect(await reopen()).toBe("https://pay.example/new");
		expect(paths()).toEqual([`POST /api/servers/${ID}/checkout`]);
		answer = () => refuse(409, "invalid_state");
		expect(await reopen()).toBeNull();
	});

	test("says why there is none", async () => {
		for (const [code, said] of [
			["payment_processing", "PAYMENT_PROCESSING"],
			["capacity_unavailable", "SHOP_SOLD_OUT"],
			["forbidden", "SHOP_PAUSED"],
			["rate_limited", "SHOP_BUSY"],
		] as const) {
			answer = () => refuse(409, code);
			// biome-ignore lint/performance/noAwaitInLoops: one answer at a time
			expect(await reopen()).toBe(said);
		}
		process.env.SPONSORED_SALES = "off";
		expect(await reopen()).toBe("SHOP_CLOSED");
	});
});

describe("a sold server", () => {
	test("is found again by its purchase, never another one's", async () => {
		answer = () =>
			Response.json({
				servers: [
					{ externalRef: "other", id: "b".repeat(24) },
					{ externalRef: REF, id: ID },
				],
			});
		expect((await findShopServer(REF))?.id).toBe(ID);
		expect(paths()).toEqual([`GET /api/servers?externalRef=${REF}`]);
		answer = () => Response.json({ servers: [] });
		expect(await findShopServer(REF)).toBeNull();
	});

	test("is gone only when Alchemy says so", async () => {
		expect(await readShopServer(ID)).toBeNull();
		answer = () => Response.json({ id: ID, status: "deleted" });
		expect(await readShopServer(ID)).toBeNull();
		answer = () => new Response("no such page", { status: 404 });
		await expect(readShopServer(ID)).rejects.toMatchObject({ status: 404 });
		answer = () => refuse(503, "internal");
		await expect(readShopServer(ID)).rejects.toMatchObject({ status: 502 });
		answer = () => refuse(401, "unauthorized");
		await expect(readShopServer(ID)).rejects.toMatchObject({ status: 502 });
		delete process.env.ALCHEMY_SHOP_API_KEY;
		await expect(readShopServer(ID)).rejects.toMatchObject({
			code: "SHOP_CLOSED",
		});
	});

	test("stops and resumes its renewal", async () => {
		const currentPeriodEnd = "2027-02-01T00:00:00.000Z";
		answer = ({ url }) =>
			Response.json({
				cancelAtPeriodEnd: url.endsWith("/cancel"),
				currentPeriodEnd,
				serverId: ID,
			});
		expect(await endRenewal(ID)).toEqual({
			cancelAtPeriodEnd: true,
			currentPeriodEnd,
		});
		expect(await resumeRenewal(ID)).toEqual({
			cancelAtPeriodEnd: false,
			currentPeriodEnd,
		});
		expect(paths()).toEqual([
			`POST /api/partner/servers/${ID}/cancel`,
			`POST /api/partner/servers/${ID}/resume`,
		]);
		answer = () => refuse(409, "subscription_ended");
		const error = await resumeRenewal(ID).catch((e: unknown) => e);
		expect(panelCode(error)).toBe("subscription_ended");
	});

	test("is deleted only while nobody paid", async () => {
		answer = () => Response.json({ id: ID, status: "active" });
		await expect(deleteUnpaid(ID)).rejects.toMatchObject({ status: 409 });
		expect(paths()).toEqual([`GET /api/servers/${ID}`]);
		calls = [];
		answer = () => Response.json({ id: ID, status: "pending_payment" });
		await deleteUnpaid(ID);
		expect(paths()).toEqual([
			`GET /api/servers/${ID}`,
			`DELETE /api/servers/${ID}`,
		]);
		calls = [];
		answer = () => refuse(404, "not_found");
		await deleteUnpaid(ID);
		expect(paths()).toEqual([`GET /api/servers/${ID}`]);
	});
});

describe("the signature of a message", () => {
	const NOW = 1_800_000_000_000;
	const BODY = '{"version":1,"event":"server.active","name":"Ünï"}';
	const sign = (body: string, seconds: number, secret = SECRET) =>
		createHmac("sha256", secret).update(`${seconds}.${body}`).digest("hex");
	const header = (seconds = NOW / 1000, body = BODY) =>
		`t=${seconds},v1=${sign(body, seconds)}`;

	test("is right for these exact bytes", () => {
		expect(verifyAlchemySignature(header(), BODY, NOW)).toBe(true);
		expect(verifyAlchemySignature(header(), `${BODY} `, NOW)).toBe(false);
		expect(
			verifyAlchemySignature(
				`t=${NOW / 1000},v1=${sign(BODY, NOW / 1000, "whsec_other")}`,
				BODY,
				NOW
			)
		).toBe(false);
	});

	test("any one of several is enough while a secret changes", () => {
		const other = sign(BODY, NOW / 1000, "whsec_other");
		const good = sign(BODY, NOW / 1000);
		expect(
			verifyAlchemySignature(
				`t=${NOW / 1000},v0=old,v1=${other},v1=${good}`,
				BODY,
				NOW
			)
		).toBe(true);
	});

	test("ends after five minutes, in both directions", () => {
		const at = NOW / 1000;
		for (const [seconds, ok] of [
			[at - 300, true],
			[at - 301, false],
			[at + 300, true],
			[at + 301, false],
		] as const) {
			expect(verifyAlchemySignature(header(seconds), BODY, NOW)).toBe(ok);
		}
	});

	test("anything malformed is refused", () => {
		const good = sign(BODY, NOW / 1000);
		for (const wrong of [
			undefined,
			"",
			"nonsense",
			`v1=${good}`,
			`t=${NOW / 1000}`,
			`t=abc,v1=${good}`,
			`t=${NOW / 1000},v1=${good.slice(2)}`,
			`t=${NOW / 1000},v1=${good},broken`,
		]) {
			expect(verifyAlchemySignature(wrong, BODY, NOW)).toBe(false);
		}
	});

	test("without a secret nothing is believed", () => {
		process.env.ALCHEMY_WEBHOOK_SECRET = " ";
		expect(verifyAlchemySignature(header(), BODY, NOW)).toBe(false);
	});
});
