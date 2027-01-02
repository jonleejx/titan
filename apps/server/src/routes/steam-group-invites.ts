// Steam group invites for new players (#164), for the Steam bot. Mounted at
// /api/tradebot/group-invites by ./index.ts.
//
//   POST /claim   the invites to send now
//   POST /:id     { sent }
//
// The same bot, token and key as ./steam-chat.ts, so TRADEBOT_ENABLED=false or
// unset secrets turn these routes off too (503).
import { Hono } from "hono";
import { z } from "zod";

import { ENV } from "../env.server";
import { type AppEnv, objectId, validate } from "../lib/http";
import { describe, documentAuth } from "../lib/route-meta";
import {
	claimGroupInvites,
	finishGroupInvite,
	STEAM_GROUP_ID64,
} from "../services/steam-group-invites/claim";
import { botAuth, mongoNonceStore } from "../services/tradebot/auth";
import { botApiSecrets, liveTradebotConfig } from "../services/tradebot/config";

const AUTH_NOTE =
	"Server-to-server (the Steam bot): the same bearer token and signed request as the trade bot's payment routes.";

const config = liveTradebotConfig(ENV);

const claimAnswer = z.object({
	groupId: z.string().describe("The group's 64-bit Steam id"),
	invites: z.array(z.object({ id: z.string(), steamId: z.string() })),
});
const reportBody = z.object({ sent: z.boolean() });
const reportAnswer = z.object({ recorded: z.boolean() });

export const steamGroupInviteRoutes = new Hono<AppEnv>();

steamGroupInviteRoutes.use(
	"*",
	documentAuth({ role: "steam-chat", schemes: ["bearer"] }),
	botAuth({
		nonces: mongoNonceStore,
		onReject: (c, code) => {
			c.get("log")?.set({
				steamGroupInvites: { action: "bot.auth.reject", code },
			});
			c.get("log")?.setLevel("warn");
		},
		secrets: () => botApiSecrets(config),
	})
);

steamGroupInviteRoutes.post(
	"/claim",
	describe({
		description: `${AUTH_NOTE} New players who joined a game server for the first time a day ago, to invite to the Steam group. Each invite is given out once, a few per call and a limited number per day. Empty while the "steamGroupInvites" flag is off.`,
		response: claimAnswer,
		summary: "Fetch the Steam group invites to send",
		tags: ["tradebot"],
	}),
	async (c) => {
		const invites = await claimGroupInvites();
		c.get("log")?.set({ steamGroupInvites: { given: invites.length } });
		return c.json({ groupId: STEAM_GROUP_ID64, invites });
	}
);

steamGroupInviteRoutes.post(
	"/:id",
	describe({
		description: `${AUTH_NOTE} Reports one fetched invite: sent true when Steam took it, false when it did not. It is not tried again either way.`,
		response: reportAnswer,
		summary: "Report a Steam group invite",
		tags: ["tradebot"],
	}),
	validate("param", z.object({ id: objectId })),
	validate("json", reportBody),
	async (c) =>
		c.json({
			recorded: await finishGroupInvite(
				c.req.valid("param").id,
				c.req.valid("json").sent
			),
		})
);
