// GET /api/social/players?ids=...: what the site shows beside a player's name
// and picture, for a list of players in one request (the /thanks guests,
// #1470).
import { PLAYER_CARDS_MAX } from "@hype/contracts/social-limits";
import { steamId64Schema } from "@hype/contracts/tf2-shared/ids";
import { Hono } from "hono";
import { z } from "zod";

import { type AppEnv, cacheFor, validate } from "../../lib/http";
import { describe } from "../../lib/route-meta";
import { contributorPlayers } from "../../services/social/contributor-players";
import { playerCards } from "../../services/social/player-cards";

/** 17 digits and a comma for each id. */
const MAX_LENGTH = PLAYER_CARDS_MAX * 18;

const players = z.record(
	z.string(),
	z.looseObject({
		avatar: z.string(),
		level: z.number(),
		name: z.string(),
		rebirths: z.number().optional(),
		steamId: z.string(),
	})
);

export const playerCardRoutes = new Hono<AppEnv>().get(
	"/",
	describe({
		response: z.object({ players }),
		summary: `Name, picture, level, flair, role mark and guild tag by SteamID64, for up to ${PLAYER_CARDS_MAX} players (comma-separated); players without a profile are left out`,
		tags: ["social"],
	}),
	validate(
		"query",
		z.object({
			ids: z
				.string()
				.max(MAX_LENGTH)
				.default("")
				.transform((s) => s.split(",").filter(Boolean))
				.pipe(z.array(steamId64Schema).max(PLAYER_CARDS_MAX)),
		})
	),
	async (c) => {
		cacheFor(c, 120);
		return c.json(await playerCards(c.req.valid("query").ids));
	}
);

// GET /api/social/contributors: the Titan profiles on the Contributors page.
export const contributorPlayerRoutes = new Hono<AppEnv>().get(
	"/",
	describe({
		response: z.object({ players }),
		summary:
			"The player cards of the people on the Contributors page, by GitHub account id; only of those who show their GitHub link on a public profile",
		tags: ["social"],
	}),
	async (c) => {
		cacheFor(c, 120);
		return c.json(await contributorPlayers());
	}
);
