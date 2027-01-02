// Domain contract: recordings of matches (titantf/titan#259).
//
//   GET  /demos/config     may this server record, and how large a file
//   POST /demos            one finished file: where to send it
//   POST /demos/:id/done   the file is there
//
// game/server/demo-upload.py on the server's host asks these and sends the
// file straight to private storage, so it never goes through the website.
import { z } from "zod";

import { MapName } from "./maps";

const DEMO_FILE_RE = /^[A-Za-z0-9][\w.-]*\.dem(?:\.(?:gz|bz2|zst|xz))?$/;
/** Unix seconds; a time in milliseconds is refused. */
const UnixSeconds = z.number().int().min(0).max(4_102_444_800);

const Off = z.object({ enabled: z.literal(false) });

export const DemosConfigResponse = z.union([
	z.object({
		enabled: z.literal(true),
		/** Of the file as it is sent, so compressed. */
		maxBytes: z.number().int().positive(),
	}),
	Off,
]);
export type DemosConfigResponse = z.infer<typeof DemosConfigResponse>;

export const DemoCreateBody = z
	.object({
		endedAt: UnixSeconds,
		/** Its own name per server: the same name again is the same demo. */
		file: z.string().max(120).regex(DEMO_FILE_RE, "Invalid demo file name"),
		map: MapName,
		sizeBytes: z.number().int().positive(),
		startedAt: UnixSeconds,
	})
	.strict();
export type DemoCreateBody = z.infer<typeof DemoCreateBody>;

export const DemoCreateResponse = z.union([
	/** It is there already: the local file can go. */
	z.object({
		enabled: z.literal(true),
		id: z.string(),
		uploaded: z.literal(true),
	}),
	z.object({
		enabled: z.literal(true),
		/** Send exactly these with the PUT, and Content-Length. */
		headers: z.record(z.string(), z.string()),
		id: z.string(),
		/** Takes the file once, for an hour. */
		uploadUrl: z.string(),
	}),
	Off,
]);
export type DemoCreateResponse = z.infer<typeof DemoCreateResponse>;

export const DemoDoneResponse = z.union([
	z.object({ ok: z.literal(true) }),
	Off,
]);
export type DemoDoneResponse = z.infer<typeof DemoDoneResponse>;
