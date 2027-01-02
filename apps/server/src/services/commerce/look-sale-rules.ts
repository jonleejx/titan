// The sale rules of a website look bought outside the shop: the Loadout's
// Wardrobe pickers and the Flair route take the credits themselves, not through
// executePurchase (./purchase). The look is the same store item there, so what
// staff set on it (dates, Titan+ only, a number of copies) holds there too.
import type { SaleRules } from "@hype/contracts/commerce";
import {
	SITE_ITEM_TYPE,
	type SiteItemSource,
	siteItemOfFunction,
	TF2_WARDROBE_FUNCTION,
} from "@hype/contracts/site-items";
import { StoreItemModel } from "@hype/db";

import { siteStoreItems } from "../inventory/site-items";
import { type StoreItemLean, saleRulesOf } from "./items";
import { takeSaleRules, withSaleRule } from "./sale-rules";
import type { ClientSession, ObjectId } from "./types";

/**
 * Refuse a look that is not sold to this player now, and take its limited copy.
 * Call it inside the transaction that charges the player. A look without a
 * store item yet has no rules.
 */
export async function takeLookSaleRules(
	userId: ObjectId | string,
	look: { id: string; source: SiteItemSource },
	session: ClientSession
): Promise<void> {
	const items = await siteStoreItems(look.source, [look.id], session);
	const lines = [...items.values()].map((_id) => ({ item: { _id } }));
	if (lines.length > 0) {
		await takeSaleRules({ userId }, lines, session);
	}
}

/**
 * The rules of TF2's own looks, by the look's id; none for a look without one.
 * For the Loadout's picker, which shows them like the shop does: the unlock
 * checks them again.
 */
export async function tf2LookSaleRules(): Promise<Map<string, SaleRules>> {
	const rows = await StoreItemModel.find(
		{
			...withSaleRule,
			function: TF2_WARDROBE_FUNCTION,
			type: SITE_ITEM_TYPE,
		},
		"function limitSold plusOnly saleEndsAt saleStartsAt shopLimit"
	).lean<StoreItemLean[]>();
	return new Map(
		rows.flatMap((row) => {
			const id = siteItemOfFunction(row.function)?.id;
			const rules = saleRulesOf(row);
			return id && rules ? [[id, rules] as const] : [];
		})
	);
}
