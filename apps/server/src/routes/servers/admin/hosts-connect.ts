// Connect a game server's machine to Alchemy and disconnect it
// (titantf/titan#666, services/servers/hosts/connect.ts). Root only, and only
// for a server the member's grant covers. Nothing happens on the machine; each
// one is in the staff log. The answer to a connect holds the token of the
// machine's agent once, so it is never kept for a repeated request.
import {
	CONNECT_NAME_MAX,
	CONNECT_PLACE_IDS,
	CONNECT_UNIT_MAX,
} from "@hype/contracts/staff-server-connect";
import { HOST_FEATURE_ROLES as ROLE } from "@hype/contracts/staff-server-hosts";
import { Hono } from "hono";
import { z } from "zod";

import {
	type AppEnv,
	rateLimit,
	requireRole,
	validate,
} from "../../../lib/http";
import { idempotent } from "../../../lib/idempotency";
import { describe } from "../../../lib/route-meta";
import {
	connectHost,
	disconnectHost,
	HOST_ADDRESS_TAKEN,
	HOST_CONNECT_OFF,
	HOST_CONNECTED_ALREADY,
	HOST_NOT_FROM_HERE,
} from "../../../services/servers/hosts/connect";
import { logAs, PANEL_ERRORS, requireHostScope } from "./hosts";
import { idParam, text } from "./shared";
import { okResponse } from "./staff-content";

export const hostConnectRoutes = new Hono<AppEnv>()
	.post(
		"/hosts/:id/connection",
		describe({
			errors: [
				...PANEL_ERRORS,
				HOST_CONNECT_OFF,
				HOST_CONNECTED_ALREADY,
				HOST_ADDRESS_TAKEN,
			],
			response: z.object({
				agentToken: z.string(),
				alchemyId: z.string(),
				controlPlaneUrl: z.string(),
			}),
			status: 201,
			summary:
				"Connect a server's machine to Alchemy. Changes nothing on the machine; the agent's token is in this answer only.",
		}),
		requireRole(ROLE.connect),
		requireHostScope,
		rateLimit({ key: "servers.hosts-connect", max: 10, windowMs: 60_000 }),
		idempotent({ maxStoredBytes: 0 }),
		validate("param", idParam),
		validate(
			"json",
			z.object({
				fileOwner: text(21).default(""),
				ipv4: text(15),
				name: text(CONNECT_NAME_MAX),
				place: z.enum(CONNECT_PLACE_IDS),
				unit: text(CONNECT_UNIT_MAX),
			})
		),
		async (c) => {
			c.header("Cache-Control", "no-store");
			return c.json(
				await connectHost(
					c.req.valid("param").id,
					c.req.valid("json"),
					logAs(c)
				),
				201
			);
		}
	)
	.delete(
		"/hosts/:id/connection",
		describe({
			errors: [...PANEL_ERRORS, HOST_CONNECT_OFF, HOST_NOT_FROM_HERE],
			response: okResponse,
			summary:
				"Disconnect a server's machine from Alchemy. The machine and its files stay as they are.",
		}),
		requireRole(ROLE.connect),
		requireHostScope,
		rateLimit({ key: "servers.hosts-connect", max: 10, windowMs: 60_000 }),
		idempotent(),
		validate("param", idParam),
		async (c) => {
			await disconnectHost(c.req.valid("param").id, logAs(c));
			return c.json({ ok: true as const });
		}
	);
