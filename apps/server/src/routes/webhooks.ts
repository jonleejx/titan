// Notices from other services. Mounted at /api/webhooks.
//
//   POST /alchemy   the account webhook of Titan's Alchemy account: a bought
//                   sponsored server was paid, renewed, stopped or deleted
//                   (titantf/titan#672)
//
// Off until ALCHEMY_WEBHOOK_SECRET is set: every request is then answered 401,
// the same as a wrong signature. No session and no cookie is read; the path is
// exempt from the origin check for cookie-less requests only (lib/http.ts
// `csrf`). A notice proves nothing about a payment: it only says which server
// to read at Alchemy again, so an old, doubled or late one does no harm.
import { Hono } from "hono";
import { z } from "zod";

import {
	badRequest,
	HttpError,
	isDomainError,
	unauthorized,
} from "../lib/errors";
import { type AppEnv, rateLimit } from "../lib/http";
import { describe, documentAuth } from "../lib/route-meta";
import { verifyAlchemySignature } from "../services/servers/sponsored/shop/alchemy";
import { syncFromWebhook } from "../services/servers/sponsored/shop/reconcile";

/** Alchemy waits 10 seconds for the answer and sends the notice again after. */
const ANSWER_WITHIN_MS = 8000;

const NOT_READ = {
	code: "ALCHEMY_NOT_READ",
	description: "The server could not be read at Alchemy yet: send it again",
	status: 503,
} as const;

/** Only what says which server it is; the rest is not used. */
const notice = z.object({
	server: z.object({
		externalRef: z.string().max(200).optional(),
		id: z.string().min(1).max(64),
	}),
	test: z.boolean().default(false),
});

const noticeResponse = z.object({
	status: z.enum(["done", "test", "unknown"]),
});

/** Null when the text is not JSON, and a notice is never null. */
function jsonOf(text: string): unknown {
	try {
		return JSON.parse(text);
	} catch {
		return null;
	}
}

function parseNotice(rawBody: string) {
	const parsed = notice.safeParse(jsonOf(rawBody));
	if (!parsed.success) {
		throw badRequest("Not a notice about a server");
	}
	return parsed.data;
}

/** Null when it took too long; the work goes on and the next notice finds it done. */
async function inTime<T>(work: Promise<T>): Promise<T | null> {
	let timer: ReturnType<typeof setTimeout> | undefined;
	const late = new Promise<null>((resolve) => {
		timer = setTimeout(() => resolve(null), ANSWER_WITHIN_MS);
	});
	try {
		return await Promise.race([work, late]);
	} finally {
		clearTimeout(timer);
	}
}

export const webhookRoutes = new Hono<AppEnv>().post(
	"/alchemy",
	describe({
		description:
			"Called by Alchemy only, for the servers of Titan's account there. The body is accepted when X-Alchemy-Signature is the HMAC-SHA256 of its time and the raw body with the shared secret, at most five minutes old. The server is then read at Alchemy again; nothing else in the body is used. While no secret is set every request is answered 401.",
		errors: [{ code: "UNAUTHORIZED", status: 401 }, NOT_READ],
		response: noticeResponse,
		summary: "Alchemy's notices about bought sponsored servers",
		tags: ["servers"],
	}),
	documentAuth({ role: "alchemy-webhook", schemes: ["alchemy"] }),
	// Before the signature check, so guesses are limited too.
	rateLimit({
		by: "ip",
		key: "webhooks.alchemy",
		max: 240,
		store: "memory",
		windowMs: 60_000,
	}),
	async (c) => {
		const rawBody = await c.req.text();
		if (!verifyAlchemySignature(c.req.header("x-alchemy-signature"), rawBody)) {
			throw unauthorized("Invalid signature");
		}
		const { server, test } = parseNotice(rawBody);
		if (test) {
			return c.json({ status: "test" as const });
		}
		const status = await inTime(
			syncFromWebhook({
				externalRef: server.externalRef ?? null,
				serverId: server.id,
			}).catch((error: unknown) => {
				// Alchemy did not answer or refused; anything else is our own fault.
				if (isDomainError(error)) {
					return null;
				}
				throw error;
			})
		);
		if (!status) {
			throw new HttpError(503, NOT_READ.code, NOT_READ.description);
		}
		return c.json({ status });
	}
);
