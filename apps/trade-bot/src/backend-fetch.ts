// One question to the backend over HTTP, always on a connection of its own.
//
// While the site is released, the server behind the backend's name changes
// twice within a minute. A kept connection may then lead to a server that is
// gone: nothing answers, and the try ends only with its time. So none is kept.
// The other half, an old address, is in the Dockerfile
// (BUN_CONFIG_DNS_TIME_TO_LIVE_SECONDS).
import { sleep } from "./backoff";
import type { SignedHeaders } from "./signing";

/** The first try of a GET: enough for an answer, and time is left for a second one. */
const FIRST_TRY_MS = 5000;
/** Bun counts the age of a looked-up address in whole seconds: after this a try looks it up again. */
const NEW_LOOKUP_MS = 1100;

interface Question {
	body: string;
	fetch: typeof fetch;
	/** Asked for every try: the server takes each signature once. */
	headers: () => SignedHeaders;
	method: "GET" | "POST";
	/** For all tries together. */
	timeoutMs: number;
	url: string;
}

interface Answer {
	ok: boolean;
	status: number;
	statusText: string;
	text: string;
}

async function ask(question: Question, timeoutMs: number): Promise<Answer> {
	const isGet = question.method === "GET";
	const res = await question.fetch(question.url, {
		body: isGet ? undefined : question.body,
		headers: {
			...question.headers(),
			accept: "application/json",
			...(isGet ? {} : { "content-type": "application/json" }),
		},
		keepalive: false,
		method: question.method,
		redirect: "error",
		signal: AbortSignal.timeout(timeoutMs),
	});
	return {
		ok: res.ok,
		status: res.status,
		statusText: res.statusText,
		text: await res.text(),
	};
}

/**
 * Throws when no whole answer came. A GET is asked a second time then. A POST
 * never is: without an answer nobody knows whether the server did it, so only
 * a caller that knows it may come twice sends it again.
 */
export async function exchange(question: Question): Promise<Answer> {
	const { method, timeoutMs } = question;
	if (method === "POST") {
		return ask(question, timeoutMs);
	}
	const started = performance.now();
	const spent = () => performance.now() - started;
	try {
		return await ask(
			question,
			Math.min(FIRST_TRY_MS, Math.ceil(timeoutMs / 3))
		);
	} catch {
		await sleep(Math.max(0, NEW_LOOKUP_MS - spent()));
		return ask(question, Math.max(1, Math.ceil(timeoutMs - spent())));
	}
}
