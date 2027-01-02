/// <reference types="bun" />
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { RequestTimeoutError } from "@hype/contracts/http-client";

import { createAuthFetch } from "./auth-fetch";

const URL_OF_SESSION = "https://titan.test/api/auth/get-session";
const SIGNED_IN = { headers: { cookie: "session=a" }, method: "GET" };
const FAST = { pauses: [0, 0], timeoutMs: 10 };

/** Answers one after another: a status, or null for a lost connection. */
function server(answers: (number | null)[]) {
	let asked = 0;
	return {
		asked: () => asked,
		fetch: () => {
			const status = answers[asked] ?? null;
			asked += 1;
			return status === null
				? Promise.reject(new TypeError("Network request failed"))
				: Promise.resolve(new Response("{}", { status }));
		},
	};
}

/** A connection that drops without closing: only the limit ends the request. */
const silent = (_url: string, init: RequestInit) =>
	new Promise<Response>((_resolve, reject) => {
		init.signal?.addEventListener("abort", () => reject(new Error("aborted")));
	});

describe("loading the session", () => {
	test("a try that failed is made again, so the player is not shown as signed out", async () => {
		const { asked, fetch } = server([null, 502, 200]);
		const res = await createAuthFetch(fetch, FAST)(URL_OF_SESSION, SIGNED_IN);
		expect(res.status).toBe(200);
		expect(asked()).toBe(3);
	});

	test("an answer of the server counts at once, also a refusal", async () => {
		const { asked, fetch } = server([401, 200]);
		const res = await createAuthFetch(fetch, FAST)(URL_OF_SESSION, SIGNED_IN);
		expect(res.status).toBe(401);
		expect(asked()).toBe(1);
	});

	test("signed out, one try is enough", async () => {
		const { asked, fetch } = server([null, 200]);
		await expect(
			createAuthFetch(fetch, FAST)(URL_OF_SESSION, { method: "GET" })
		).rejects.toThrow("Network request failed");
		expect(asked()).toBe(1);
	});

	test("ends when the connection never answers", async () => {
		const error = await createAuthFetch(silent, FAST)(
			URL_OF_SESSION,
			SIGNED_IN
		).catch((caught: unknown) => caught);
		expect(error).toBeInstanceOf(RequestTimeoutError);
	});

	test("stops when the auth client gives the request up", async () => {
		const gaveUp = new AbortController();
		let asked = 0;
		const request = createAuthFetch(
			(url, init) => {
				asked += 1;
				return silent(url, init);
			},
			{ pauses: [0, 0], timeoutMs: 5000 }
		)(URL_OF_SESSION, { ...SIGNED_IN, signal: gaveUp.signal });
		gaveUp.abort();
		await expect(request).rejects.toThrow("aborted");
		expect(asked).toBe(1);
	});
});

test("a request that changes something is sent once", async () => {
	const { asked, fetch } = server([502, 200]);
	const res = await createAuthFetch(fetch, FAST)(
		"https://titan.test/api/auth/sign-out",
		{ ...SIGNED_IN, method: "POST" }
	);
	expect(res.status).toBe(502);
	expect(asked()).toBe(1);
});

test("the auth client of the app sends its requests this way", () => {
	const source = readFileSync(
		new URL("./auth-client.ts", import.meta.url),
		"utf8"
	);
	expect(source).toContain("customFetchImpl: createAuthFetch(");
});
