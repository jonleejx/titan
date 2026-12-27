// What account deletion does with the litters a player paid for (#3228): a pet
// that somebody else owns by now keeps its family, without the breeder's
// SteamID, and an egg that still grows goes with the account.
//
// Run: bun test src/services/core/account-data/pet-breedings.test.ts
import { expect, setDefaultTimeout, test } from "bun:test";
import { petBreedingPrice, petEggReadyAt } from "@hype/contracts/pets/breeding";

import { SERVER_TEST_DB_URL } from "../../../testing/db";

process.env.DATABASE_URL = SERVER_TEST_DB_URL;
process.env.JOBS_ENABLED = "false";

const { InventoryItemModel, mongoose, PetBreedingModel } = await import(
	"@hype/db"
);
const { makePlayer, serialOfRow, setupHistoryDb } = await import(
	"../../inventory/history-test-helpers"
);
const { breedPets, hatchBredEgg } = await import(
	"../../inventory/pets/breeding"
);
const { petFamily } = await import("../../inventory/pets/breeding-views");
const { givePet, TEST_GENES } = await import("../../inventory/pets/testing");
const { eraseAccount } = await import("./delete");

setDefaultTimeout(60_000);

setupHistoryDb();

const NOW = new Date("2026-12-26T12:00:00Z");
const PRICE = petBreedingPrice(TEST_GENES, TEST_GENES);

type Player = Awaited<ReturnType<typeof makePlayer>>;

/** Lay an egg of two new pets of `player`. */
async function lay(player: Player, now: Date) {
	const a = await givePet(player, { gender: "female" });
	const b = await givePet(player, { gender: "male" });
	const { egg } = await breedPets(
		player,
		{ petIds: [a.id, b.id], price: PRICE },
		now
	);
	return egg.id;
}

test("a pet that was sold keeps its family when its breeder leaves", async () => {
	const breeder = await makePlayer("breeder", { credits: 10_000_000 });
	const buyer = await makePlayer("buyer", { credits: 10_000_000 });
	const readyAt = petEggReadyAt(NOW);
	const { pet } = await hatchBredEgg(breeder, await lay(breeder, NOW), readyAt);
	await InventoryItemModel.updateOne(
		{ _id: pet.id },
		{ $set: { steamId: buyer.steamId, userId: buyer.userId } }
	);
	const serial = await serialOfRow(pet.id);
	const parentsOf = async () =>
		(await petFamily(serial)).parents.map((parent) => parent.pet.serial);
	const parents = await parentsOf();
	expect(parents).toHaveLength(2);
	await lay(breeder, readyAt);
	await lay(buyer, readyAt);

	const tally = await eraseAccount({
		steamId: breeder.steamId,
		userId: new mongoose.Types.ObjectId(String(breeder.userId)),
	});
	expect(tally.failed).toEqual([]);
	expect(tally.deleted.pet_breedings).toBe(1);
	expect(await parentsOf()).toEqual(parents);
	const left = await PetBreedingModel.find().sort({ paidAt: 1 }).lean();
	expect(left.map(({ state, steamId }) => [state, steamId])).toEqual([
		["hatched", ""],
		["growing", buyer.steamId],
	]);
});
