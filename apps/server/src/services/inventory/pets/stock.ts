// The pet foods and eggs a player has (#1608), counted by kind. Wrapped
// presents are left out: nobody can feed or hatch one before it is unwrapped.
import { PET_EGG_ITEM_TYPE, PET_FOOD_ITEM_TYPE } from "@hype/contracts/pets";
import type { PetEggStock, PetFoodStock } from "@hype/contracts/pets/api";
import {
	PET_FOOD_KEYS,
	PET_FOODS,
	type PetFoodKey,
	petFoodOf,
} from "@hype/contracts/pets/care";
import type { SpecialEggStock } from "@hype/contracts/pets/incubator-api";
import {
	SPECIAL_EGG_KEYS,
	specialEggOfItem,
} from "@hype/contracts/pets/special-eggs";
import { InventoryItemModel, mongoose, StoreItemModel } from "@hype/db";

import { tradedCopies } from "../auto-slot-rules";
import { toItemDefView } from "../catalog";
import type { ClientSession, Id, StoreItemDoc } from "../items";
import { copyRank } from "../use-order";
import { NOT_WRAPPED } from "../wrapped";

type ObjectId = mongoose.Types.ObjectId;

interface Held {
	_id: ObjectId;
	count: number;
	first: { favourite: boolean; id: ObjectId };
}

const itemsOfTypes = (types: string[], session?: ClientSession) =>
	StoreItemModel.find({ type: { $in: types } }, null, { session })
		.sort({ _id: 1 })
		.lean<StoreItemDoc[]>();

/**
 * How many copies of each of `itemIds` a player has, and the one to use first:
 * the oldest, one in a trade (#5275) and then a favourite (#3227) only when
 * there is nothing else.
 */
async function heldOf(
	userId: Id,
	itemIds: ObjectId[]
): Promise<Map<string, Held>> {
	if (itemIds.length === 0) {
		return new Map();
	}
	const traded = [...(await tradedCopies(userId, null))];
	const rows = await InventoryItemModel.aggregate<Held>([
		{
			$match: {
				itemId: { $in: itemIds },
				userId: new mongoose.Types.ObjectId(String(userId)),
				...NOT_WRAPPED,
			},
		},
		{
			$group: {
				_id: "$itemId",
				count: { $sum: 1 },
				// Compared field by field, so the order of these fields counts.
				first: {
					$min: {
						favourite: { $ifNull: ["$favourite", false] },
						traded: { $in: [{ $toString: "$_id" }, traded] },
						id: "$_id",
					},
				},
			},
		},
	]);
	return new Map(rows.map((row) => [String(row._id), row]));
}

/** The catalogue items that are the food `key`. */
export async function foodItems(
	key: PetFoodKey,
	session?: ClientSession
): Promise<StoreItemDoc[]> {
	const items = await itemsOfTypes([PET_FOOD_ITEM_TYPE], session);
	return items.filter((item) => petFoodOf(item.function) === key);
}

/**
 * The eggs "Hatch N" uses next: the oldest `count`, of one kind with `itemId`.
 * Eggs in a trade come after the others (#5275) and favourites last (#3007),
 * wrapped ones are left out. So are special eggs (#5430): the player starts and
 * opens those one by one.
 */
export async function nextEggIds(
	userId: Id,
	count: number,
	itemId?: string
): Promise<string[]> {
	const items = await itemsOfTypes([PET_EGG_ITEM_TYPE]);
	const kinds = items.filter(
		(item) =>
			!specialEggOfItem(item) && (!itemId || String(item._id) === itemId)
	);
	const rows = await InventoryItemModel.find(
		{ itemId: { $in: kinds.map((item) => item._id) }, userId, ...NOT_WRAPPED },
		{ _id: 1, favourite: 1 }
	)
		.sort({ _id: 1 })
		.lean();
	const traded = await tradedCopies(userId, null);
	return rows
		.map(({ _id, favourite }) => {
			const id = String(_id);
			return { id, rank: copyRank({ favourite }, traded.has(id)) };
		})
		.toSorted((a, b) => a.rank - b.rank)
		.slice(0, count)
		.map(({ id }) => id);
}

/** The special eggs a player has and did not start (#5430). */
export async function specialEggStock(userId: Id): Promise<SpecialEggStock[]> {
	const items = (await itemsOfTypes([PET_EGG_ITEM_TYPE])).filter((item) =>
		specialEggOfItem(item)
	);
	const held = await heldOf(
		userId,
		items.map((item) => item._id)
	);
	return SPECIAL_EGG_KEYS.flatMap((egg) =>
		items.flatMap((item) => {
			const has = held.get(String(item._id));
			return has && specialEggOfItem(item) === egg
				? [
						{
							count: has.count,
							egg,
							id: String(has.first.id),
							item: toItemDefView(item),
						},
					]
				: [];
		})
	);
}

/** What a player can feed and hatch. Special eggs are in `specialEggStock`. */
export async function petStock(
	userId: Id
): Promise<{ eggs: PetEggStock[]; foods: PetFoodStock[] }> {
	const items = await itemsOfTypes([PET_FOOD_ITEM_TYPE, PET_EGG_ITEM_TYPE]);
	const held = await heldOf(
		userId,
		items.map((item) => item._id)
	);
	const eggs: PetEggStock[] = [];
	const foods = new Map<PetFoodKey, PetFoodStock>();
	for (const item of items) {
		const has = held.get(String(item._id));
		if (!has || specialEggOfItem(item)) {
			continue;
		}
		if (item.type === PET_EGG_ITEM_TYPE) {
			eggs.push({
				count: has.count,
				id: String(has.first.id),
				item: toItemDefView(item),
			});
			continue;
		}
		const key = petFoodOf(item.function);
		if (key) {
			const { fill, name } = PET_FOODS[key];
			foods.set(key, {
				count: (foods.get(key)?.count ?? 0) + has.count,
				fill,
				item: toItemDefView(item),
				key,
				name,
			});
		}
	}
	return {
		eggs,
		foods: PET_FOOD_KEYS.flatMap((key) => foods.get(key) ?? []),
	};
}
