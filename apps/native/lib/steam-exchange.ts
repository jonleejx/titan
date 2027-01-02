// The last step of a Steam sign-in: the one-time code for the session.
// Platform-free (bun-tested); `lib/auth-client.ts` brings the fetch.
import {
	MUTATION_TIMEOUT_MS,
	RequestTimeoutError,
	timeoutSignal,
} from "@hype/contracts/http-client";
import type { SteamCodeExchangeResponse } from "@hype/contracts/push";

export type ExchangeResult =
	| { ok: true; session: SteamCodeExchangeResponse }
	/** `reason`: a code of `signInErrorText`. */
	| { ok: false; reason: string };

interface Answer {
	body:
		| (Partial<SteamCodeExchangeResponse> & {
				code?: string;
				error?: { code?: string };
		  })
		| null;
	ok: boolean;
	status: number;
}

/** Why the exchange failed. Only the server's own code says that the code expired. */
function reasonOf({ body, status }: Answer): string {
	if (status >= 500) {
		// Also a proxy's page while the server restarts.
		return "steam_sign_in_failed";
	}
	if (status === 429) {
		return "too_many_tries";
	}
	// Better Auth answers `{ code, message }`, the API `{ error: { code } }`.
	return (body?.code ?? body?.error?.code ?? "no_session").toLowerCase();
}

/**
 * Send the exchange once (the code works once). It ends after `ms` with the
 * whole answer or without: React Native's Android client waits for ever, and
 * with it the sign-in button.
 */
export async function exchangeForSession(
	doFetch: (input: string, init: RequestInit) => Promise<Response>,
	url: string,
	init: RequestInit,
	ms = MUTATION_TIMEOUT_MS
): Promise<ExchangeResult> {
	const deadline = timeoutSignal(ms);
	const late = new Promise<never>((_resolve, reject) => {
		deadline.signal.addEventListener(
			"abort",
			() => reject(new RequestTimeoutError(ms)),
			{ once: true }
		);
	});
	const ask = async (): Promise<Answer> => {
		const res = await doFetch(url, { ...init, signal: deadline.signal });
		const body = (await res.json().catch(() => null)) as Answer["body"];
		return { body, ok: res.ok, status: res.status };
	};
	let answer: Answer;
	try {
		answer = await Promise.race([ask(), late]);
	} catch {
		return { ok: false, reason: "connection_lost" };
	} finally {
		deadline.clear();
	}
	return answer.ok && answer.body?.setCookie
		? { ok: true, session: answer.body as SteamCodeExchangeResponse }
		: { ok: false, reason: reasonOf(answer) };
}
