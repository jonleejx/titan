// A robot head and a custom weapon made before #1718, once their flags are on:
// each is traded, given as a gift, and listed and sold. The refusals of a
// broken weapon are in ./listings.test.ts and ./trades.test.ts. A listed weapon
// that wore down since the buyer saw it is not sold.
// Requires the local replica set: bun test apps/server/src/services/market
import { describe, expect, test } from "bun:test";
import {
	InventoryItemModel,
	MarketListingModel,
	StoreItemModel,
} from "@hype/db";
import {
	KEPT_WEAPON_ITEM_TYPE,
	ROBOT_HEAD_ITEM_TYPE,
} from "@hype/game-contract";

import { openKeptItems } from "../game/items/kept-trade-flags";
import { tradeForListing } from "./listing-trade";
import { buyListing, createListing } from "./listings";
import {
	balanceOf,
	giveItem,
	giveWeapon,
	makeItem,
	makeTrader,
	offerInput,
	setupMarketDatabase,
} from "./market.fixtures";
import { getOrCreateSecret } from "./trade-partner";
import { acceptOffer, sendOffer } from "./trades";

setupMarketDatabase();

describe("robot heads and custom weapons players already own (#1718)", () => {
	for (const [type, give] of [
		[ROBOT_HEAD_ITEM_TYPE, giveItem],
		[KEPT_WEAPON_ITEM_TYPE, giveWeapon],
	] as const) {
		test(`${type}: traded, given and sold`, async () => {
			const alice = await makeTrader("alice");
			const bob = await makeTrader("bob", { credits: 5000 });
			const secret = await getOrCreateSecret(bob.userId);
			const def = await StoreItemModel.create({
				isGiftable: false,
				isMarketable: false,
				isTradable: false,
				name: `An old ${type}`,
				quality: "Epic",
				type,
			});
			const hat = await makeItem();
			const [swapped, given, listed, bobsHat] = await Promise.all([
				give(alice, def._id),
				give(alice, def._id),
				give(alice, def._id),
				giveItem(bob, hat._id),
			]);
			await openKeptItems(true);

			const swap = await sendOffer(
				alice,
				offerInput(bob, secret, {
					myItems: [String(swapped._id)],
					theirItems: [String(bobsHat._id)],
				})
			);
			await acceptOffer(bob, swap.id);
			const gift = await sendOffer(
				alice,
				offerInput(bob, secret, { gift: true, myItems: [String(given._id)] })
			);
			await acceptOffer(bob, gift.id);
			const listing = await createListing(alice, listed._id, 500);
			await buyListing(bob, listing.id);

			const owned = (userId: typeof bob.userId, itemId: typeof def._id) =>
				InventoryItemModel.countDocuments({ itemId, userId });
			expect(await owned(bob.userId, def._id)).toBe(3);
			expect(await owned(alice.userId, def._id)).toBe(0);
			expect(await owned(alice.userId, hat._id)).toBe(1);
		});
	}
});

describe("a listed weapon that wore down since the buyer saw it", () => {
	/** A weapon of alice on sale, full on the page and now at `durability` of 900. */
	async function wornListing(durability: number, forItems = false) {
		const alice = await makeTrader("alice");
		const bob = await makeTrader("bob", { credits: 5000 });
		const def = await makeItem();
		const hat = await makeItem(1000, "A Hat");
		const weapon = await giveWeapon(alice, def._id);
		await giveItem(bob, hat._id);
		const listing = await createListing(
			alice,
			weapon._id,
			forItems ? 0 : 500,
			forItems ? [{ itemId: String(hat._id), quantity: 1 }] : []
		);
		await MarketListingModel.updateOne(
			{ _id: listing.id },
			{ $set: { "snapshot.weapon.durability": durability } }
		);
		const weaponsOfBob = () =>
			InventoryItemModel.countDocuments({
				itemId: def._id,
				userId: bob.userId,
			});
		return { bob, id: listing.id, weaponsOfBob };
	}

	test("far more worn: not sold and nothing is paid, until the buyer saw it", async () => {
		const { bob, id, weaponsOfBob } = await wornListing(450);
		await expect(buyListing(bob, id, 100)).rejects.toMatchObject({
			code: "LISTING_CHANGED",
			status: 409,
		});
		expect((await balanceOf(bob)).credits).toBe(5000);
		expect(await weaponsOfBob()).toBe(0);
		expect((await MarketListingModel.findById(id).lean())?.status).toBe(
			"active"
		);
		await buyListing(bob, id, 50);
		expect((await balanceOf(bob)).credits).toBe(4500);
		expect(await weaponsOfBob()).toBe(1);
	});

	test("the wear of normal play does not stop the sale", async () => {
		const { bob, id, weaponsOfBob } = await wornListing(810);
		await buyListing(bob, id, 100);
		expect(await weaponsOfBob()).toBe(1);
	});

	test("a listing that asks for items is compared too", async () => {
		const { bob, id, weaponsOfBob } = await wornListing(450, true);
		await expect(
			tradeForListing(bob, id, undefined, 100)
		).rejects.toMatchObject({ code: "LISTING_CHANGED" });
		expect(await weaponsOfBob()).toBe(0);
		await tradeForListing(bob, id, undefined, 50);
		expect(await weaponsOfBob()).toBe(1);
	});
});
