// Revolvers with random stats that were stored in the sapper's slot (#3230)
// move to the gun slot, wherever they are, with their loadout picks.
import { beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { weaponSlotId } from "@hype/contracts/weapon-loadout";
import {
	BankItemModel,
	InventoryItemModel,
	LoadoutSlotModel,
	MarketListingModel,
	mongoose,
	SecretSantaParcelModel,
	StoreItemModel,
} from "@hype/db";
import type { KeptWeapon } from "@hype/game-contract";

import { clearGameDb, setupGameTests } from "../../game/testing/setup";
import { moveRevolvers, moveRevolversOnce } from "./revolver-slot";

const GUN = weaponSlotId(8, 0);
const SAPPER = weaponSlotId(8, 1);

beforeAll(async () => {
	await setupGameTests(["StoreItem"]);
}, 120_000);

beforeEach(async () => {
	await clearGameDb();
	await mongoose.connection.collection("data_migrations").deleteMany({});
});

const id = () => new mongoose.Types.ObjectId();

const weapon = (over: Partial<KeptWeapon> = {}): KeptWeapon => ({
	attrs: [],
	classType: 8,
	defindex: 61,
	entityClass: "tf_weapon_revolver",
	slot: 1,
	source: "find",
	title: "Sharp Ambassador",
	...over,
});

const define = (key: string, description: string) =>
	StoreItemModel.create({
		description,
		name: key,
		type: "Custom Weapon",
		weaponKey: key,
	});

const ambassador = () =>
	define("random:61:8:Rare", "Spy secondary weapon with random stats.");

const slotsOf = async (userId: mongoose.Types.ObjectId) =>
	(await LoadoutSlotModel.find({ userId }).sort({ slot: 1 }).lean()).map(
		({ slot }) => slot
	);

describe("moveRevolvers", () => {
	test("every revolver, its text and its pick go to the gun slot", async () => {
		const { _id: itemId } = await ambassador();
		const userId = id();
		const copy = await InventoryItemModel.create({
			itemId,
			userId,
			weapon: weapon(),
		});
		await BankItemModel.create({ itemId, userId, weapon: weapon() });
		await LoadoutSlotModel.create({
			inventoryId: copy._id,
			itemId,
			preset: 0,
			slot: SAPPER,
			userId,
		});
		await MarketListingModel.collection.insertOne({
			itemId,
			price: 100,
			sellerId: userId,
			snapshot: { weapon: weapon() },
			status: "active",
		});
		await SecretSantaParcelModel.collection.insertOne({
			items: [{ itemId: id() }, { itemId, weapon: weapon() }],
			state: "wrapped",
		});

		expect(await moveRevolvers()).toEqual({ picks: 1, texts: 1, weapons: 4 });

		const held = await InventoryItemModel.findById(copy._id).lean();
		expect(held?.weapon?.slot).toBe(0);
		expect(held?.weapon?.title).toBe("Sharp Ambassador");
		expect(held?.updatedAt).toEqual(copy.updatedAt);
		expect((await BankItemModel.findOne().lean())?.weapon?.slot).toBe(0);
		const listing = await MarketListingModel.collection.findOne({});
		expect(listing?.snapshot.weapon.slot).toBe(0);
		const parcel = await SecretSantaParcelModel.collection.findOne({});
		expect(parcel?.items[1].weapon.slot).toBe(0);
		expect(await slotsOf(userId)).toEqual([GUN]);
		expect((await StoreItemModel.findById(itemId).lean())?.description).toBe(
			"Spy primary weapon with random stats."
		);
		expect(await moveRevolvers()).toEqual({ picks: 0, texts: 0, weapons: 0 });
	});

	test("a knife and another class's weapon stay", async () => {
		const knife = await define("random:4:8:Rare", "Spy melee weapon.");
		const pistol = await define("random:209:9:Rare", "Engineer weapon.");
		await InventoryItemModel.create([
			{
				itemId: knife._id,
				userId: id(),
				weapon: weapon({ entityClass: "tf_weapon_knife", slot: 2 }),
			},
			{
				itemId: pistol._id,
				userId: id(),
				weapon: weapon({ classType: 9, entityClass: "tf_weapon_pistol" }),
			},
		]);
		expect(await moveRevolvers()).toEqual({ picks: 0, texts: 0, weapons: 0 });
	});

	test("a gun the player picked in the same preset stays", async () => {
		const { _id: itemId } = await ambassador();
		const userId = id();
		const copy = await InventoryItemModel.create({
			itemId,
			userId,
			weapon: weapon(),
		});
		const row = { itemId, preset: 0, userId };
		await LoadoutSlotModel.create([
			{ ...row, inventoryId: id(), slot: GUN },
			{ ...row, inventoryId: copy._id, slot: SAPPER },
		]);
		expect(await moveRevolvers()).toEqual({ picks: 0, texts: 1, weapons: 1 });
		expect(await slotsOf(userId)).toEqual([GUN, SAPPER]);
	});
});

describe("moveRevolversOnce", () => {
	test("goes on until a run finds nothing, then never runs again", async () => {
		const { _id: itemId } = await ambassador();
		const make = () =>
			InventoryItemModel.create({ itemId, userId: id(), weapon: weapon() });
		await make();
		expect((await moveRevolversOnce())?.weapons).toBe(1);
		await make();
		expect((await moveRevolversOnce())?.weapons).toBe(1);
		expect((await moveRevolversOnce())?.weapons).toBe(0);
		expect(await moveRevolversOnce()).toBeNull();
	});
});
