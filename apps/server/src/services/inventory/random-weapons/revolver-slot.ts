// A Spy's revolver with random stats was stored in weapon slot 1, the sapper's
// (#3230): it had no 3D view, and in game it took the sapper's place. The pool
// has the game's slot now (./pool.ts), and this moves the ones players have,
// with their loadout picks. Run by the job `revolver-slot`; safe to run again.
import { weaponSlotId } from "@hype/contracts/weapon-loadout";
import {
	BirthdayGiftModel,
	InventoryItemModel,
	LoadoutSlotModel,
	MarketListingModel,
	mongoose,
	SecretSantaParcelModel,
	StoreItemModel,
} from "@hype/db";
import { isDuplicateKeyError } from "@hype/db/lib/errors";

import { moveWeaponSlot } from "../item-gateway-adopt";
import { invalidateItemCaches } from "../staff-items/audit";

const SPY = 8;
const REVOLVER = "tf_weapon_revolver";
const GUN = 0;
const SAPPER = 1;
const OLD_TEXT = /^Spy secondary weapon/;

/** The catalog entries of Spy weapons with random stats (../kept-weapon-def.ts). */
const SPY_WEAPONS = {
	$regex: `^random:\\d+:${SPY}:`,
	$type: "string",
} as const;

/** `data_migrations` marker: every revolver is in the gun slot. */
export const REVOLVER_SLOT_MIGRATION_ID = "revolver-slot-3230";

export interface RevolverSlotReport {
	/** Loadout picks that moved with their weapon. */
	picks: number;
	/** Catalog texts that said "Spy secondary weapon". */
	texts: number;
	/** Weapons, wherever they are. */
	weapons: number;
}

/** The revolvers in presents that are still wrapped. */
async function movePresents(): Promise<number> {
	const wrapped = {
		items: {
			$elemMatch: { "weapon.entityClass": REVOLVER, "weapon.slot": SAPPER },
		},
		state: "wrapped" as const,
	};
	const path = "items.$[one].weapon.slot";
	const update = { $set: { [path]: GUN } };
	const options = {
		arrayFilters: [
			{ "one.weapon.entityClass": REVOLVER, "one.weapon.slot": SAPPER },
		],
		timestamps: false,
	};
	const [gifts, parcels] = await Promise.all([
		BirthdayGiftModel.updateMany(wrapped, update, options),
		SecretSantaParcelModel.updateMany(wrapped, update, options),
	]);
	return gifts.modifiedCount + parcels.modifiedCount;
}

/**
 * Moves the picks of a revolver from the sapper's slot to the gun's. One whose
 * preset has a gun picked already stays: a pick in the wrong slot gives no
 * weapon, and the player's own choice for the gun wins.
 */
async function movePicks(itemIds: readonly mongoose.Types.ObjectId[]) {
	const picks = await LoadoutSlotModel.find(
		{ itemId: { $in: [...itemIds] }, slot: weaponSlotId(SPY, SAPPER) },
		{ inventoryId: 1 }
	).lean();
	const revolvers = await InventoryItemModel.find(
		{
			_id: { $in: picks.flatMap(({ inventoryId }) => inventoryId ?? []) },
			"weapon.entityClass": REVOLVER,
		},
		{ _id: 1 }
	).lean();
	const isRevolver = new Set(revolvers.map(({ _id }) => String(_id)));
	let moved = 0;
	for (const { _id, inventoryId } of picks) {
		if (!isRevolver.has(String(inventoryId))) {
			continue;
		}
		try {
			// biome-ignore lint/performance/noAwaitInLoops: one-off step, a taken slot fails its own row only
			const result = await LoadoutSlotModel.updateOne(
				{ _id, inventoryId, slot: weaponSlotId(SPY, SAPPER) },
				{ $set: { slot: weaponSlotId(SPY, GUN) } }
			);
			moved += result.modifiedCount;
		} catch (error) {
			if (!isDuplicateKeyError(error)) {
				throw error;
			}
		}
	}
	return moved;
}

/** Puts every revolver with random stats, its text and its picks in the gun slot. */
export async function moveRevolvers(): Promise<RevolverSlotReport> {
	const defs = await StoreItemModel.find(
		{ weaponKey: SPY_WEAPONS },
		{ _id: 1 }
	).lean();
	const itemIds = defs.map(({ _id }) => _id);
	const [copies, listed, presents, texts] = await Promise.all([
		moveWeaponSlot(itemIds, REVOLVER, { from: SAPPER, to: GUN }),
		MarketListingModel.updateMany(
			{
				itemId: { $in: itemIds },
				"snapshot.weapon.entityClass": REVOLVER,
				"snapshot.weapon.slot": SAPPER,
				status: "active",
			},
			{ $set: { "snapshot.weapon.slot": GUN } },
			{ timestamps: false }
		),
		movePresents(),
		// A Spy has no other weapon with random stats that said "secondary".
		StoreItemModel.updateMany(
			{ _id: { $in: itemIds }, description: OLD_TEXT },
			[
				{
					$set: {
						description: {
							$replaceOne: {
								find: "Spy secondary weapon",
								input: "$description",
								replacement: "Spy primary weapon",
							},
						},
					},
				},
			],
			{ updatePipeline: true }
		),
	]);
	// After the weapons: a pick counts only in its weapon's own slot.
	const picks = await movePicks(itemIds);
	const weapons = copies + listed.modifiedCount + presents;
	if (weapons + picks + texts.modifiedCount > 0) {
		invalidateItemCaches();
	}
	return { picks, texts: texts.modifiedCount, weapons };
}

const markers = () =>
	mongoose.connection.collection<{ _id: string; at: Date }>("data_migrations");

/**
 * Runs until it finds nothing left to move, then never again (null). The first
 * run is while a server of the old version may still make a weapon, so a run
 * that moved something is not the last one.
 */
export async function moveRevolversOnce(): Promise<RevolverSlotReport | null> {
	const _id = REVOLVER_SLOT_MIGRATION_ID;
	if (await markers().findOne({ _id })) {
		return null;
	}
	const report = await moveRevolvers();
	if (report.weapons + report.picks + report.texts === 0) {
		await markers().updateOne(
			{ _id },
			{ $setOnInsert: { at: new Date() } },
			{ upsert: true }
		);
	}
	return report;
}
