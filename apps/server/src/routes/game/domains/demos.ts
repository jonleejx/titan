// The recordings a game server sends in (titantf/titan#259):
//   GET  /demos/config     may this server record, and how large a file
//   POST /demos            one finished file: a link to send it to
//   POST /demos/:id/done   the file is there
// Off answers 200 `{"enabled":false}`, so a server simply does nothing.
import {
	DemoCreateBody,
	DemoCreateResponse,
	DemoDoneResponse,
	DemosConfigResponse,
} from "@hype/game-contract";
import { Hono } from "hono";
import { z } from "zod";

import { objectId, validate } from "../../../lib/http";
import { describe } from "../../../lib/route-meta";
import {
	createDemo,
	demosConfig,
	finishDemo,
} from "../../../services/servers/demos/demos";
import { type GameEnv, gameServer, perServerLimit } from "../auth";

export const demosGameRoutes = new Hono<GameEnv>()
	.get(
		"/demos/config",
		describe({
			response: DemosConfigResponse,
			summary:
				"Whether the calling server may send in match recordings (official only)",
			tags: ["game"],
		}),
		perServerLimit("game.demos.config", 30),
		async (c) =>
			c.json(DemosConfigResponse.parse(await demosConfig(gameServer(c))))
	)
	.post(
		"/demos",
		describe({
			description:
				"The same file name again is the same recording, with a fresh link. Without `uploadUrl` it is stored already.",
			errors: [
				{
					code: "DEMO_TOO_LARGE",
					description: "Larger than `maxBytes`",
					status: 413,
				},
			],
			response: DemoCreateResponse,
			summary: "A link to send one match recording to",
			tags: ["game"],
		}),
		perServerLimit("game.demos.create", 30),
		validate("json", DemoCreateBody),
		async (c) =>
			c.json(
				DemoCreateResponse.parse(
					await createDemo(gameServer(c), c.req.valid("json"))
				)
			)
	)
	.post(
		"/demos/:id/done",
		describe({
			errors: [
				{
					code: "NOT_FOUND",
					description: "Not a recording of this server",
					status: 404,
				},
				{
					code: "DEMO_NOT_UPLOADED",
					description: "The storage does not have the file",
					status: 409,
				},
				{
					code: "FILE_STORE_DOWN",
					description: "The storage did not answer",
					status: 503,
				},
			],
			response: DemoDoneResponse,
			summary: "A match recording was sent",
			tags: ["game"],
		}),
		perServerLimit("game.demos.done", 30),
		validate("param", z.object({ id: objectId })),
		async (c) =>
			c.json(
				DemoDoneResponse.parse(
					await finishDemo(gameServer(c), c.req.valid("param").id)
				)
			)
	);
