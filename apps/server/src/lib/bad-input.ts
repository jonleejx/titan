/**
 * Input that no route can read, answered with a 400 before it reaches code
 * that throws on it (titantf/titan#6982).
 */
import type { Context, MiddlewareHandler } from "hono";

import { DomainError, HttpError } from "./errors";

/**
 * An address with a zero byte (`?q=a%00b`). Searches put the text into a
 * database pattern, and the driver throws on a zero byte there.
 */
export const refuseZeroByte: MiddlewareHandler = (c, next) => {
	if (c.req.url.includes("%00")) {
		throw new HttpError(
			400,
			"VALIDATION_ERROR",
			"The address may not hold a zero byte"
		);
	}
	return next();
};

/**
 * The form of a route that reads it itself instead of through
 * `validate("form")`: a field sent more than once is a list. A form that is
 * broken or cut off is a 400.
 */
export async function readForm(c: Context) {
	// Read first, so that a body over the limit keeps its 413.
	await c.req.arrayBuffer();
	try {
		return await c.req.parseBody({ all: true });
	} catch (cause) {
		throw new DomainError(
			400,
			"BAD_REQUEST",
			"The form could not be read",
			undefined,
			{ cause }
		);
	}
}
