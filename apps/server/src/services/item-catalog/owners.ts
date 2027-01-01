// Who owns an item, for its catalog page (#1078): every holder with a public
// profile and inventory, most copies first. Players who hide either count in
// the totals only and are never named, whoever is looking, so the answer is
// the same for everybody and can be cached.
import { CATALOG_OWNERS_LISTED } from "@hype/contracts/item-catalog";
import type {
	CatalogOwners,
	CatalogOwnersQuery,
} from "@hype/contracts/item-catalog-schemas";
import {
	InventoryItemModel,
	type mongoose,
	ProfileModel,
	StoreItemModel,
} from "@hype/db";
import { pageResult } from "@hype/db/lib/pagination";

import { itemRefFilter } from "../commerce/items";
import { loadHistoryPlayers } from "../inventory/history-players";
import { copies } from "../inventory/staff-items/owned-counts";
import { BRIEF_STALE_MS } from "../stats/cache";
import { cachedAndSaved, SLOW_COUNT_OWNERS } from "../stats/saved-count";
import { isCatalogItem } from "./list";
import { CATALOG_FIELDS, type CatalogDoc } from "./view";

type ObjectId = mongoose.Types.ObjectId;

/** How long one count of an item's owners is shared by its pages. */
const OWNERS_TTL_MS = 60_000;
/**
 * `hidesItems` as a query: neither the inventory nor the profile is private.
 * With `userId`, the fields of one profile index (packages/db
 * profile-indexes.ts): one more field here and every holder is opened again.
 */
const OPEN_PROFILE = {
	"settings.privateInventory": { $ne: true },
	"settings.privateProfile": { $ne: true },
} as const;
/** Characters of a user id. */
const ID_LENGTH = 24;
/** The cache keys of the counts (tests clear them). */
export const OWNERS_CACHE_PREFIX = "items:catalog:owners:";

interface Holder {
	_id: ObjectId;
	n: number;
}

/**
 * The count of an item that the cache keeps for minutes. The holders the list
 * may name, most copies first, are one text and one list of numbers: an object
 * and an id for each holder took several times the memory, for every item
 * somebody looked at (#5724).
 */
export interface Holders {
	copies: number;
	/** The copies of each named holder. */
	namedCopies: number[];
	/** The user ids of the named holders, one after the other. */
	namedIds: string;
	owners: number;
}

/** Which holders have a public profile and inventory, as user ids. */
export async function openHolders(
	all: readonly Pick<Holder, "_id">[]
): Promise<Set<string>> {
	const found = await ProfileModel.find(
		{ ...OPEN_PROFILE, userId: { $in: all.map((holder) => holder._id) } },
		{ _id: 0, userId: 1 }
	).lean<{ userId: ObjectId }[]>();
	return new Set(found.map((profile) => String(profile.userId)));
}

/**
 * The totals of everybody who holds the item, and the `listed` holders with
 * the most copies. The database counts: a common item has hundreds of
 * thousands of holders, and reading them all here, then the profile of each,
 * kept whoever opened the page first waiting for up to 12 s (#2032).
 */
export async function loadHolders(
	itemId: ObjectId,
	listed = CATALOG_OWNERS_LISTED
): Promise<Holders> {
	const [counted] = await InventoryItemModel.aggregate<{
		top: Holder[];
		totals: Pick<Holders, "copies" | "owners">[];
	}>([
		{ $match: { itemId } },
		{ $group: { _id: "$userId", n: copies } },
		{
			$facet: {
				top: [{ $sort: { n: -1, _id: 1 } }, { $limit: listed }],
				totals: [
					{
						$group: { _id: null, copies: { $sum: "$n" }, owners: { $sum: 1 } },
					},
				],
			},
		},
	]).allowDiskUse(true);
	const top = counted?.top ?? [];
	const open = await openHolders(top);
	const named = top.filter((holder) => open.has(String(holder._id)));
	return {
		copies: counted?.totals[0]?.copies ?? 0,
		namedCopies: named.map((holder) => holder.n),
		namedIds: named.map((holder) => String(holder._id)).join(""),
		owners: counted?.totals[0]?.owners ?? 0,
	};
}

/** The named holders from place `start` on, at most `limit` of them. */
function namedPage(holders: Holders, start: number, limit: number) {
	return holders.namedCopies.slice(start, start + limit).map((n, i) => {
		const at = (start + i) * ID_LENGTH;
		return { n, userId: holders.namedIds.slice(at, at + ID_LENGTH) };
	});
}

/** One page of an item's owners by its id or legacy number, or null. */
export async function catalogOwners(
	ref: string,
	query: CatalogOwnersQuery
): Promise<CatalogOwners | null> {
	const doc = await StoreItemModel.findOne(
		itemRefFilter(ref),
		CATALOG_FIELDS
	).lean<CatalogDoc>();
	if (!(doc && isCatalogItem(doc))) {
		return null;
	}
	const itemId = doc._id as unknown as ObjectId;
	const holders = await cachedAndSaved(
		`${OWNERS_CACHE_PREFIX}${String(itemId)}`,
		OWNERS_TTL_MS,
		() => loadHolders(itemId),
		// Only the counts can be old: the players of a page are read below.
		BRIEF_STALE_MS,
		(count) => count.owners >= SLOW_COUNT_OWNERS
	);
	const start = (query.page - 1) * query.limit;
	const shown = namedPage(holders, start, query.limit);
	// Read again for the page: whoever went private since the count is left out.
	const players = await loadHistoryPlayers(
		shown.map((holder) => holder.userId),
		null
	);
	const items = shown.flatMap((holder) => {
		const player = players.get(holder.userId);
		return player?.steamId ? [{ copies: holder.n, player }] : [];
	});
	return {
		...pageResult(items, holders.namedCopies.length, query),
		copies: holders.copies,
		owners: holders.owners,
	};
}
