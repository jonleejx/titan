// Work package: tradebot. May the bot's Steam account be the farm target of the
// Idle server now (titantf/titan#1950)? Mounted by ./tradebot.ts. Public, because
// its callers hold no key: the game server (titan-server/farm-target.sp) and the
// account's own PC (scripts/game/farm-target/watch.ps1). It says yes or no and
// never why, so nobody learns about trades from it.
import { Hono } from "hono";
import { z } from "zod";

import { type AppEnv, rateLimit } from "../lib/http";
import { describe } from "../lib/route-meta";
import type { TradebotConfig } from "../services/tradebot/config";
import { farmTargetWanted } from "../services/tradebot/farm-target";

export function farmTargetRoutes(config: TradebotConfig) {
	const routes = new Hono<AppEnv>();
	routes.get(
		"/",
		describe({
			response: z.object({ wanted: z.boolean() }),
			summary: "May the farm target stand on the Idle server now",
			tags: ["tradebot"],
		}),
		// Two callers ask 12 times a minute each, possibly from one address.
		// Counted in memory: a database write per question would cost more than
		// the answer.
		rateLimit({
			by: "ip",
			key: "tradebot.farm-target",
			max: 120,
			store: "memory",
			windowMs: 60_000,
		}),
		async (c) => {
			let wanted = false;
			try {
				wanted = await farmTargetWanted(config);
			} catch (error) {
				// Unknown is a no: the account leaves the game and trading goes on.
				c.get("log")?.set({
					tradebot: {
						action: "farm-target.failed",
						error: error instanceof Error ? error.message : String(error),
					},
				});
				c.get("log")?.setLevel("warn");
			}
			return c.json({ wanted });
		}
	);
	return routes;
}
