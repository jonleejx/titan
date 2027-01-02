// `fetch` for the session requests (`/api/auth/*`), which the auth client
// sends by itself and not through `apiFetch`. Platform-free (bun-tested).
import {
	fetchWithTimeout,
	MUTATION_TIMEOUT_MS,
	QUERY_TIMEOUT_MS,
} from "@hype/contracts/http-client";

/** Pauses before the session is asked for again. */
const ASK_AGAIN_AFTER_MS = [1000, 3000];

type Fetch = (input: string, init: RequestInit) => Promise<Response>;

const pause = (ms: number) =>
	new Promise<void>((resolve) => {
		setTimeout(resolve, ms);
	});

/**
 * Every request ends: React Native's Android client waits for ever, and with
 * it the page that waits for the session. Loading the session of a signed-in
 * phone is tried three times, because one failed try right after the sign-in
 * showed the player as signed out. A request that changes something is sent
 * once.
 */
export function createAuthFetch(
	doFetch: Fetch,
	{ pauses = ASK_AGAIN_AFTER_MS, timeoutMs = QUERY_TIMEOUT_MS } = {}
) {
	return async (
		input: string | URL | Request,
		init: RequestInit = {}
	): Promise<Response> => {
		const url = input instanceof Request ? input.url : String(input);
		const reads = (init.method ?? "GET") === "GET";
		if (!reads) {
			return await fetchWithTimeout(doFetch, url, init, MUTATION_TIMEOUT_MS);
		}
		const send = () => fetchWithTimeout(doFetch, url, init, timeoutMs);
		// Signed out, the answer is known: no cookie, no session.
		const waits = new Headers(init.headers).has("cookie") ? pauses : [];
		for (const ms of waits) {
			// biome-ignore lint/performance/noAwaitInLoops: one try after another
			const res = await send().catch((error: unknown) => {
				if (init.signal?.aborted) {
					throw error;
				}
				return null;
			});
			if (res && res.status < 500) {
				return res;
			}
			await pause(ms);
		}
		return await send();
	};
}
