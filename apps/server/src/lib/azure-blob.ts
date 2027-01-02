// One private container of Azure Blob Storage. Every request goes out with a
// link signed for one file and one right (a service SAS), so a game server can
// send a file without ever holding the account's key.
import { createHmac } from "node:crypto";

import type { FetchLike } from "./bucket-request";
import { HttpError } from "./errors";
import { assertSafeKey } from "./s3-storage";
import { encodePath, encodeQuery } from "./sigv4";

const VERSION = "2021-12-02";
const TIMEOUT_MS = 10_000;
const MINUTE_MS = 60_000;
/** For our own requests: enough when the two clocks differ a little. */
const ASK_MINUTES = 5;
/** What a key has that an address cannot: `+`, `/` and `=`. */
const KEY_ESCAPES = /%(?:2b|2f|3d)/giu;

export interface BlobStore {
	/** A link that saves the file as `name`. */
	downloadUrl: (key: string, name: string, minutes: number) => string;
	/** Deletes the file; one that is gone already is fine. */
	remove: (key: string) => Promise<void>;
	/** Bytes of the file, or null when it is not there. */
	size: (key: string) => Promise<number | null>;
	/** A link that stores the file, and never replaces one. */
	uploadUrl: (key: string, minutes: number) => string;
}

/** Sent with the PUT to an `uploadUrl`. */
export const BLOB_UPLOAD_HEADERS = { "x-ms-blob-type": "BlockBlob" };

type Right = "c" | "d" | "r";

/**
 * The container an address names, `https://<account>:<key, URL-encoded>@<host>/<container>`;
 * null without one or when a part is missing.
 */
export function azureBlobStore(
	address: string | undefined,
	send: FetchLike = fetch
): BlobStore | null {
	const url = address && URL.canParse(address) ? new URL(address) : null;
	const container = url?.pathname.slice(1);
	const secret = Buffer.from(
		url?.password.replace(KEY_ESCAPES, decodeURIComponent) ?? "",
		"base64"
	);
	if (
		!(url?.protocol === "https:" && url.username && container && secret.length)
	) {
		return null;
	}
	const { host, username: account } = url;

	const signed = (
		key: string,
		right: Right,
		minutes: number,
		disposition = ""
	): string => {
		assertSafeKey(key);
		const end = new Date(Date.now() + minutes * MINUTE_MS);
		const expiry = `${end.toISOString().slice(0, 19)}Z`;
		// The order and the empty lines are Azure's, for this version.
		const toSign = [
			right,
			"", // start: now, whatever this clock says
			expiry,
			`/blob/${account}/${container}/${key}`,
			"", // stored policy
			"", // address range
			"https",
			VERSION,
			"b",
			"", // snapshot
			"", // encryption scope
			"", // Cache-Control
			disposition,
			"", // Content-Encoding
			"", // Content-Language
			"", // Content-Type
		].join("\n");
		const query = encodeQuery({
			...(disposition ? { rscd: disposition } : {}),
			se: expiry,
			sig: createHmac("sha256", secret).update(toSign).digest("base64"),
			sp: right,
			spr: "https",
			sr: "b",
			sv: VERSION,
		});
		return `https://${host}${encodePath(`/${container}/${key}`)}?${query}`;
	};

	/** The answer, or null when there is no such file. */
	const ask = async (key: string, method: "DELETE" | "HEAD") => {
		// Never the cause in the error: it can hold the signed link.
		const response = await send(
			signed(key, method === "HEAD" ? "r" : "d", ASK_MINUTES),
			{
				method,
				redirect: "error",
				signal: AbortSignal.timeout(TIMEOUT_MS),
			}
		).catch(() => null);
		if (
			response?.status === 404 &&
			response.headers.get("x-ms-error-code") !== "ContainerNotFound"
		) {
			return null;
		}
		if (!response?.ok) {
			throw new HttpError(
				503,
				"FILE_STORE_DOWN",
				`The file storage answered ${response?.status ?? "nothing"}`
			);
		}
		return response;
	};

	return {
		downloadUrl: (key, name, minutes) =>
			signed(key, "r", minutes, `attachment; filename="${name}"`),
		async remove(key) {
			await ask(key, "DELETE");
		},
		async size(key) {
			const response = await ask(key, "HEAD");
			return response && Number(response.headers.get("content-length"));
		},
		uploadUrl: (key, minutes) => signed(key, "c", minutes),
	};
}
