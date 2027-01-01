// Gems for a key (#6574): the Refined Metal it trades for, at the gems the bot
// pays for refined. The price is the key's own row in tf2_item_prices, which
// the tf2-item-prices job reads from backpack.tf every few hours.
//
// The margin is the exchange's own, nothing on top: 900 gems in, 1,000 gems
// out per refined (../commerce/constants.ts). A key comes back out at its sale
// price (../commerce/item-stock.ts), which is never under the price used here,
// so key -> gems -> key always loses that tenth.
import { specKey } from "@hype/contracts/tf2-trading/item-spec";
import { type Tf2ItemPriceDoc, Tf2ItemPriceModel } from "@hype/db";

import { BUY_GEMS_PER_REFINED, SCRAP_PER_REFINED } from "../commerce/constants";
import { getStock } from "../commerce/exchange";
import { KEY } from "../tf2/prices/item-prices";
import { SALE_MAX_AGE_MS } from "../tf2/prices/sale-price";

const DAY_MS = 86_400_000;

/**
 * A key counts for at most this many times its lowest day on record (the row
 * keeps 15 days with a reading). A higher price has to last that long to count
 * in full. The days are in the database, so a restart or a second server
 * changes nothing. It must stay under 1,000 / 900: then even a price pushed up
 * to the cap buys back less metal than the key cost.
 */
export const KEY_MAX_RISE = 1.05;
/** Fewer earlier days than this say nothing about a jump. */
const MIN_EARLIER_DAYS = 2;
/**
 * The hard limit, in times the shop's own ratio of key to metal, which staff
 * set: a market price over twice it or under half of it is taken for a mistake
 * and doesn't count, however long it lasts.
 */
export const KEY_MAX_OF_SHOP = 2;

export type KeyPriceRow = Pick<Tf2ItemPriceDoc, "fetchedAt" | "scrap"> &
	Partial<Pick<Tf2ItemPriceDoc, "saleHighs">>;

const isPrice = (scrap: number | null | undefined): scrap is number =>
	Number.isFinite(scrap) && Number(scrap) > 0;

/**
 * The scrap a key counts for on the market. Null without a price of the last
 * day, or without earlier days to hold it against. A lower price counts at once.
 */
export function marketScrapOf(
	row: KeyPriceRow | null,
	now: number
): number | null {
	if (!(row?.fetchedAt && isPrice(row.scrap))) {
		return null;
	}
	const readAt = row.fetchedAt.getTime();
	if (now - readAt > SALE_MAX_AGE_MS) {
		return null;
	}
	const earlier = (row.saleHighs ?? [])
		.filter(
			({ at, scrap }) => isPrice(scrap) && readAt - at.getTime() >= DAY_MS
		)
		.map(({ scrap }) => scrap);
	return earlier.length < MIN_EARLIER_DAYS
		? null
		: Math.min(row.scrap, Math.min(...earlier) * KEY_MAX_RISE);
}

/**
 * Gems for one key. Without a market price that makes sense the shop's ratio of
 * key to metal counts; 0 while the shop has no price for either: then no key is
 * taken.
 */
export function gemsPerKey(
	keyCents: number,
	refinedCents: number,
	marketScrap: number | null
): number {
	if (!(keyCents > 0 && refinedCents > 0)) {
		return 0;
	}
	const shop = (BUY_GEMS_PER_REFINED * keyCents) / refinedCents;
	const market =
		(BUY_GEMS_PER_REFINED * (marketScrap ?? 0)) / SCRAP_PER_REFINED;
	const makesSense =
		market >= shop / KEY_MAX_OF_SHOP && market <= shop * KEY_MAX_OF_SHOP;
	return Math.floor(makesSense ? market : shop);
}

/** Gems for one key right now. */
export async function keyGemRate(now = Date.now()): Promise<number> {
	const [{ key, refined }, row] = await Promise.all([
		getStock(),
		Tf2ItemPriceModel.findOne(
			{ key: specKey({ defindex: KEY, quality: "unique" }) },
			{ fetchedAt: 1, saleHighs: 1, scrap: 1 }
		).lean<KeyPriceRow>(),
	]);
	return gemsPerKey(
		key.priceCents,
		refined.priceCents,
		marketScrapOf(row, now)
	);
}
