// Presents (#1351) in the searches of the trade posts: a post shows a present
// without the item inside, so a filter must not find the post by that item.
import { InventoryItemModel, TradePostModel, WITH_GUILD_ONLY } from "@hype/db";

import { hidesItem } from "../inventory/present-view";
import { type Id, type ObjectId, toObjectId } from "./common";
import { awayPresents } from "./trade-post-presents";
import type { PostLean } from "./trade-post-views";

type Filter = Record<string, unknown>;

/** Catalogue items a search asks for. */
export interface ItemSearch {
	itemIds: ObjectId[];
	/** A post that wants one of them fits too, not only one that has it. */
	wanted: boolean;
}

/**
 * The presents on the posts of `filter` that `viewerId` may not look into: all
 * but the ones they wrapped and still have (`wrapViews`, ../inventory/copy-marks.ts).
 */
async function presentsOn(filter: Filter, viewerId: Id | null) {
	// The guild-only ones too: a present on one more post only hides more.
	const posts = await TradePostModel.find(
		filter,
		{ has: 1 },
		WITH_GUILD_ONLY
	).lean<Pick<PostLean, "has">[]>();
	const has = posts.flatMap((p) => p.has);
	const ids = has.map((h) => h.inventoryItemId);
	if (ids.length === 0) {
		return [];
	}
	const me = viewerId === null ? null : String(viewerId);
	const rows = await InventoryItemModel.find(
		{ _id: { $in: ids } },
		{ userId: 1, "wrap.by": 1 }
	).lean();
	const wrapped = rows.filter(
		({ userId, wrap }) =>
			wrap && !(me === String(userId) && me === String(wrap.by))
	);
	// The ones that left while they were wrapped: not in here any more.
	const here = new Set(rows.map((row) => String(row._id)));
	const away = await awayPresents(
		has.filter((h) => !here.has(String(h.inventoryItemId))),
		viewerId
	);
	return [
		...wrapped.map((row) => row._id),
		...[...away].flatMap(([id, copy]) =>
			hidesItem(copy.wrap) ? [toObjectId(id)] : []
		),
	];
}

/**
 * `filter` without the posts that fit one of `searches` only by what is inside
 * a present. It is part of the query, not a pass over the page: a short page
 * or its cursor would tell as much as the post does.
 */
export async function withoutHiddenMatches(
	filter: Filter,
	searches: () => Promise<ItemSearch[]>,
	viewerId: Id | null
): Promise<Filter> {
	const presents = await presentsOn(filter, viewerId);
	if (presents.length === 0) {
		return filter;
	}
	const inSight = (await searches()).map(({ itemIds, wanted }): Filter => {
		const itemId = { $in: itemIds };
		const shown = {
			has: { $elemMatch: { inventoryItemId: { $nin: presents }, itemId } },
		};
		return wanted ? { $or: [{ wantItemIds: itemId }, shown] } : shown;
	});
	return { $and: [filter, ...inSight] };
}
