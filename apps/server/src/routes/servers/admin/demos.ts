// The recordings of matches for staff (titantf/titan#259): the list, and a
// link to one file. Moderators and up, within the servers of their grant.
import { cursorQuerySchema } from "@hype/db/lib/pagination";
import { Hono } from "hono";
import { z } from "zod";

import {
	type AppEnv,
	objectId,
	rateLimit,
	requireRole,
	validate,
} from "../../../lib/http";
import { describe } from "../../../lib/route-meta";
import { staffActorOf } from "../../../lib/staff-audit";
import { timezoneQuery } from "../../../services/core/zone-days";
import { demoDownload, listDemos } from "../../../services/servers/demos/staff";
import { idParam } from "./shared";

const demosQuery = cursorQuerySchema.extend({
	/** Started on or after this day (in `timezone`). */
	from: z.iso.date().optional(),
	server: objectId.optional(),
	timezone: timezoneQuery,
	/** Started on or before this day (in `timezone`). */
	to: z.iso.date().optional(),
});

const demosResponse = z.object({
	items: z.array(
		z.object({
			endedAt: z.string(),
			file: z.string(),
			id: z.string(),
			map: z.string(),
			server: z
				.object({ id: z.string(), label: z.string(), name: z.string() })
				.nullable(),
			sizeBytes: z.number(),
			startedAt: z.string(),
		})
	),
	nextCursor: z.string().nullable(),
});

const OUTSIDE = {
	code: "OUTSIDE_STAFF_SCOPE",
	description: "A server outside the staff member's grant",
	status: 403,
};

export const demoRoutes = new Hono<AppEnv>()
	.get(
		"/demos",
		describe({
			errors: [OUTSIDE],
			response: demosResponse,
			summary: "Match recordings, newest first",
		}),
		requireRole("mod"),
		validate("query", demosQuery),
		async (c) => c.json(await listDemos(staffActorOf(c), c.req.valid("query")))
	)
	.get(
		"/demos/:id/download",
		describe({
			description:
				"A link to the file that works for five minutes. Each one is written in the staff log.",
			errors: [
				OUTSIDE,
				{ code: "NOT_FOUND", status: 404 },
				{ code: "DEMOS_NOT_SET_UP", status: 503 },
			],
			response: z.object({ url: z.string() }),
			summary: "Download a match recording",
		}),
		requireRole("mod"),
		rateLimit({ key: "servers.demo-download", max: 30, windowMs: 60_000 }),
		validate("param", idParam),
		async (c) => {
			c.header("Cache-Control", "no-store");
			return c.json(
				await demoDownload(staffActorOf(c), c.req.valid("param").id)
			);
		}
	);
