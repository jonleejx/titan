import type { CursorPage } from "@hype/contracts/pagination";
import type { LevelTags } from "@hype/contracts/social";
import { steamId64Schema } from "@hype/contracts/tf2-shared/ids";
import type { Listing } from "@hype/contracts/tf2-trading";
import { TF2_TRADING_API_PATH } from "@hype/contracts/tf2-trading/path";
import type { TradePostPage } from "@hype/contracts/trade-posts";
import type { Reputations } from "@hype/contracts/trade-reputation";
import { REPUTATION_PLAYERS_MAX } from "@hype/contracts/trade-reputation-limits";

import { apiGet, apiGetPublic } from "@/lib/api";
import { optionalRead } from "@/lib/optional-read";

import type { FirstAnswers } from "./first-trades";

/** The page waits this long for the lists, and then for the traders. */
const LISTS_MS = 800;
const TRADERS_MS = 400;

/**
 * The open trades of both kinds with their traders' scores, levels and marks,
 * for the first HTML.
 */
export async function readFirstTrades(): Promise<FirstAnswers> {
	const [trades, posts] = await Promise.all([
		optionalRead(
			apiGet<CursorPage<Listing>>(`${TF2_TRADING_API_PATH}/listings`),
			LISTS_MS
		),
		optionalRead(apiGet<TradePostPage>("/api/market/posts"), LISTS_MS),
	]);
	const traders = new Set([
		...(trades?.items ?? []).map((trade) => trade.owner.steamId),
		...(posts?.items ?? []).map((post) => post.user.steamId),
	]);
	// One id that is no account, and the read of the levels fails for everyone.
	const ids = [...traders]
		.filter((id) => steamId64Schema.safeParse(id).success)
		.slice(0, REPUTATION_PLAYERS_MAX)
		.sort();
	if (ids.length === 0) {
		return { levels: null, posts, scores: null, trades };
	}
	const players = ids.join(",");
	const [scores, tags] = await Promise.all([
		optionalRead(
			apiGet<Reputations>("/api/market/reputation", { players }),
			TRADERS_MS
		),
		optionalRead(
			apiGetPublic<LevelTags>("/api/social/levels", { ids: players }),
			TRADERS_MS
		),
	]);
	const levels =
		tags && Object.fromEntries(ids.map((id) => [id, tags.levels[id] ?? null]));
	return { levels, posts, scores, trades };
}
