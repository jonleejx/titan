// Crash reports of the popup's error boundary (`POST /api/core/client-errors`).
// Kept free of `browser.*` so it is unit-testable with bun.
import {
	CLIENT_ERRORS_PATH,
	type ClientErrorReportBase,
	clientErrorFields,
} from "@hype/contracts/http-client";
import { newRequestId, REQUEST_ID_HEADER } from "@hype/contracts/request-id";

import { CRASH_DATA } from "./build-config";

export { createReportGate } from "@hype/contracts/http-client";

export interface ExtensionClientErrorReport extends ClientErrorReportBase {
	app: "extension";
	version: string;
}

/** `moz-extension://<id>`: Firefox makes the id for each install. */
const EXTENSION_ORIGIN = /\b(chrome|moz)-extension:\/\/[\w-]+/g;

/** The text without the install's id, which would tell one player's reports apart. */
const withoutInstallId = (text: string) =>
	text.replace(EXTENSION_ORIGIN, "$1-extension://id");

/**
 * May this Firefox send crash reports? `granted` is the answer of
 * `permissions.getAll()`; its `data_collection` lists what the player allowed.
 */
export function crashReportsAllowed(granted: object): boolean {
	const allowed = "data_collection" in granted ? granted.data_collection : null;
	return Array.isArray(allowed) && allowed.includes(CRASH_DATA);
}

/** The report body for `error` thrown in `route` of build `version`. */
export function clientErrorReport(
	error: Error & { requestId?: string },
	version: string,
	route = "popup"
): ExtensionClientErrorReport {
	const fields = clientErrorFields(error, route);
	return {
		app: "extension",
		...fields,
		message: withoutInstallId(fields.message),
		stack: fields.stack && withoutInstallId(fields.stack),
		version: version.slice(0, 32),
	};
}

/**
 * Send a report. Best effort, never throws. Cookie-less on purpose: the API
 * accepts anonymous reports from any origin (the popup's origin is
 * chrome-extension://…), while a request with the site cookie would be
 * origin-checked and refused.
 */
export async function sendClientError(
	siteOrigin: string,
	report: ExtensionClientErrorReport,
	{
		fetch: doFetch = fetch,
		headers = {},
	}: { fetch?: typeof fetch; headers?: Record<string, string> } = {}
): Promise<boolean> {
	try {
		const res = await doFetch(new URL(CLIENT_ERRORS_PATH, siteOrigin).href, {
			body: JSON.stringify(report),
			credentials: "omit",
			headers: {
				"content-type": "application/json",
				...headers,
				[REQUEST_ID_HEADER]: newRequestId(),
			},
			method: "POST",
		});
		return res.ok;
	} catch {
		return false;
	}
}
