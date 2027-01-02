// The labelled sponsor lines of the website (titantf/titan#99, #953): above
// the message box of the chat page, on the home page, above the server list
// and in the sidebar.
//
//   GET  /api/chat/sponsor        the line, or null when none runs, and for
//                                 signed-out visitors, Titan+ members and
//                                 players under 18
//   GET  /api/chat/sponsor/slots  the line of every other page, the same for
//                                 everyone; the page asks who may see one
//   POST /api/chat/sponsor/count  a page showed it, or the viewer opened it:
//                                 adds one to that day's number, nothing about
//                                 the viewer is kept
import { sponsorCountSchema } from "@hype/contracts/ad-earnings";
import {
	sponsorSlotSchema,
	sponsorSlotsSchema,
} from "@hype/contracts/sponsor-lines";
import { Hono } from "hono";
import { z } from "zod";

import { ageBracketOf } from "../../lib/age-gate";
import {
	type AppContext,
	type AppEnv,
	cacheFor,
	rateLimit,
	requireUser,
	validate,
} from "../../lib/http";
import { idempotent } from "../../lib/idempotency";
import { describe } from "../../lib/route-meta";
import { countSiteSponsorLine } from "../../services/ads/counts";
import {
	sponsorLineFor,
	sponsorSlots,
} from "../../services/chat/sponsor-lines";
import { viewerOf } from "./context";

/** Who sees no line, or null for a signed-out visitor. */
function sponsorViewer(c: AppContext) {
	const viewer = viewerOf(c);
	return (
		viewer && {
			ageBracket: ageBracketOf(c.get("user")),
			plusUntil: viewer.plusUntil,
		}
	);
}

export const sponsorRoutes = new Hono<AppEnv>()
	.get(
		"/sponsor",
		describe({
			response: sponsorSlotSchema,
			summary: "The chat page's sponsor line for this viewer, or null",
		}),
		async (c) => {
			c.header("cache-control", "no-store");
			const viewer = sponsorViewer(c);
			const line = viewer ? await sponsorLineFor("site", viewer) : null;
			return c.json({ line });
		}
	)
	.get(
		"/sponsor/slots",
		describe({
			response: sponsorSlotsSchema,
			summary: "The sponsor line of the home page, server list and sidebar",
		}),
		async (c) => {
			const slots = await sponsorSlots();
			cacheFor(c, 60);
			return c.json(slots);
		}
	)
	.post(
		"/sponsor/count",
		describe({
			response: z.object({ counted: z.boolean() }),
			summary: "Count a page's sponsor line as shown or opened",
		}),
		requireUser,
		rateLimit({
			key: "chat.sponsor.count",
			max: 30,
			store: "memory",
			windowMs: 60_000,
		}),
		idempotent({ required: false }),
		validate("json", sponsorCountSchema),
		async (c) => {
			const viewer = sponsorViewer(c);
			const counted =
				viewer !== null &&
				(await countSiteSponsorLine(viewer, c.req.valid("json")));
			return c.json({ counted });
		}
	);
