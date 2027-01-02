// The signature of ayeT-Studios' server-to-server message (titantf/titan#678):
// the header holds the HMAC-SHA256, in hex, of every query parameter sorted by
// name and encoded as a form, with the publisher API key. Their docs: Callback
// signature, docs.ayetstudios.com.
import { createHmac } from "node:crypto";

import { hexEqual } from "../tradebot/signing";

export const SIGNATURE_HEADER = "x-ayetstudios-security-hash";
const SIGNATURE_RE = /^[0-9a-f]{64}$/;

/** What is signed: `a=1&b=two+words`, by name. */
function signedText(params: URLSearchParams): string {
	const sorted = new URLSearchParams(params);
	sorted.sort();
	return sorted.toString();
}

export const signMessage = (apiKey: string, params: URLSearchParams): string =>
	createHmac("sha256", apiKey).update(signedText(params), "utf8").digest("hex");

/** The header against the message, in constant time. */
export function messageSignatureValid(
	apiKey: string,
	params: URLSearchParams,
	header: string | undefined
): boolean {
	const given = header?.trim().toLowerCase() ?? "";
	const wellFormed = SIGNATURE_RE.test(given);
	// A malformed header is still compared, so it takes the same time.
	const equal = hexEqual(
		wellFormed ? given : "0".repeat(64),
		signMessage(apiKey, params)
	);
	return equal && wellFormed;
}
