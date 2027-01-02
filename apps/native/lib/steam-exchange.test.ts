/// <reference types="bun" />
import { describe, expect, test } from "bun:test";

import { signInErrorText } from "./sign-in-error";
import { exchangeForSession } from "./steam-exchange";

const URL_OF_EXCHANGE = "https://titan.test/api/auth/steam/exchange";

const exchange = (answer: () => Promise<Response>, ms?: number) =>
	exchangeForSession(answer, URL_OF_EXCHANGE, { method: "POST" }, ms);

/** What the player reads after this answer. */
async function textAfter(answer: () => Promise<Response>, ms?: number) {
	const result = await exchange(answer, ms);
	return result.ok ? "signed in" : signInErrorText(result.reason);
}

const EXPIRED = signInErrorText("invalid_code");

describe("the code for the session", () => {
	test("gives the session", async () => {
		const result = await exchange(() =>
			Promise.resolve(Response.json({ setCookie: "session=a; Path=/" }))
		);
		expect(result.ok && result.session.setCookie).toBe("session=a; Path=/");
	});

	test("without an answer it ends, so the button is free again", async () => {
		const never = () => new Promise<Response>(() => undefined);
		expect(await textAfter(never, 10)).toBe(signInErrorText("connection_lost"));
	});

	test("an answer that stops halfway ends too", async () => {
		const half = () =>
			Promise.resolve(new Response(new ReadableStream<Uint8Array>()));
		expect(await textAfter(half, 10)).toBe(signInErrorText("connection_lost"));
	});

	test("a lost connection is said in our words", async () => {
		const lost = () => Promise.reject(new TypeError("Network request failed"));
		expect(await textAfter(lost)).toBe(signInErrorText("connection_lost"));
	});

	test("only an expired code is called expired", async () => {
		const page = (status: number) => () =>
			Promise.resolve(new Response("<html></html>", { status }));
		const refused = () =>
			Promise.resolve(
				Response.json(
					{ code: "INVALID_CODE", message: "Invalid or expired sign-in code" },
					{ status: 401 }
				)
			);
		expect(await textAfter(refused)).toBe(EXPIRED);
		expect(await textAfter(page(502))).toBe(
			signInErrorText("steam_sign_in_failed")
		);
		expect(await textAfter(page(403))).not.toBe(EXPIRED);
		// The sign-in page of a hotel's network.
		expect(await textAfter(page(200))).not.toBe(EXPIRED);
		const tooMany = () =>
			Promise.resolve(
				Response.json(
					{ message: "Too many requests. Please try again later." },
					{ status: 429 }
				)
			);
		expect(await textAfter(tooMany)).toBe(signInErrorText("too_many_tries"));
	});

	test("a ban keeps its own words", async () => {
		const banned = () =>
			Promise.resolve(Response.json({ code: "BANNED_USER" }, { status: 403 }));
		expect(await textAfter(banned)).toBe(signInErrorText("banned_user"));
	});
});
