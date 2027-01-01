// A Hunt Card that drops (#6859) while something holds it: the listing,
// auction, bundle, trade offer or present is closed first, as for a card that
// goes back into play (#2027). What a game holds stays with the player.
//
// Run: bun test src/services/hunt/drop-places.test.ts
import {
	beforeAll,
	beforeEach,
	expect,
	setDefaultTimeout,
	test,
} from "bun:test";
import { HOUR_MS } from "@hype/contracts/auction-rules";
import {
	BankItemModel,
	CollectionSlotModel,
	InventoryItemModel,
	MarketAuctionModel,
	MarketListingModel,
	MysteryboxModel,
	mongoose,
	ProfileModel,
	StoreItemModel,
	TradeOfferModel,
} from "@hype/db";
import { withTransaction } from "@hype/db/lib/tx";

import {
	A,
	B,
	join,
	ok,
	run,
} from "../game/presentation-gamemodes/presentation-gamemodes.fixtures";
import { clearGameDb, setupGameTests } from "../game/testing/setup";
import { createSimServer, type SimServer } from "../game/testing/sim";
import { slotIntoCollection } from "../inventory/collection";
import { holdItems } from "../inventory/holds";
import { grantItems } from "../inventory/items";
import { placeBid, startAuction } from "../market/auctions";
import { createListing } from "../market/listings";
import { createMysterybox } from "../market/mysteryboxes";
import { getOrCreateSecret } from "../market/trade-partner";
import { sendOffer } from "../market/trades";
import {
	cardRow,
	findCard,
	HUNT_TEST_MODELS,
	MAP,
	makePlayer,
	type Player,
	runHunt,
	setRun,
} from "./hunt.fixtures";

setDefaultTimeout(30_000);

let app: Awaited<ReturnType<typeof setupGameTests>>;
let sim: SimServer;
let sam: Player;
let kim: Player;
let serial: number;
/** Sam's inventory row with the card. */
let copyId: string;

/** Sam dies; how many cards fell. */
async function die(): Promise<number> {
	const r = await run(sim, "hunt.card.drop", A, {
		death: "death-1",
		map: MAP,
		why: "death",
	});
	return ok<{ cards: unknown[] }>(r).cards.length;
}

/** The copy is gone everywhere, and Kim can take the card. */
async function expectDropped(): Promise<void> {
	expect(await InventoryItemModel.countDocuments({ serial })).toBe(0);
	expect(await BankItemModel.countDocuments({ deleted: false, serial })).toBe(
		0
	);
	const { drop, foundBy } = await cardRow(1);
	expect(foundBy).toBeNull();
	const r = await run(sim, "hunt.card.claim", B, { placement: drop?.id });
	expect(ok<{ result: string }>(r).result).toBe("yours");
}

beforeAll(async () => {
	app = await setupGameTests(HUNT_TEST_MODELS);
}, 120_000);

beforeEach(async () => {
	await clearGameDb();
	sam = await makePlayer(A);
	kim = await makePlayer(B);
	sim = await createSimServer(app);
	await join(sim, [A, B]);
	await runHunt();
	await setRun({ drops: true, dropsFrom: new Date("2026-01-01T00:00:00Z") });
	serial = await findCard(sam, 1);
	const row = await InventoryItemModel.findOne({ serial }).lean();
	copyId = String(row?._id);
});

test("for sale: the listing comes down", async () => {
	await createListing(sam, copyId, 500);
	expect(await die()).toBe(1);
	expect(await MarketListingModel.countDocuments({ status: "active" })).toBe(0);
	await expectDropped();
});

test("in an auction: the leading bid goes back", async () => {
	await ProfileModel.updateOne(
		{ userId: kim.userId },
		{ $set: { credits: 1000 } }
	);
	const auction = await startAuction(sam, {
		buyout: null,
		durationMs: 24 * HOUR_MS,
		inventoryItemId: copyId,
		startPrice: 100,
	});
	await placeBid(kim, auction._id, 100);
	expect(await die()).toBe(1);
	const bidder = await ProfileModel.findOne({ userId: kim.userId }).lean();
	expect(bidder?.credits).toBe(1000);
	const after = await MarketAuctionModel.findById(auction._id).lean();
	expect(after?.status).not.toBe("active");
	await expectDropped();
});

test("two cards and a hat in one bundle: both fall, the hat comes back", async () => {
	const second = await findCard(sam, 2);
	const other = await InventoryItemModel.findOne({ serial: second }).lean();
	const hat = await StoreItemModel.create({
		name: "Plain Hat",
		price: 1000,
		quality: "Rare",
	});
	const [hatId] = await grantItems(sam, hat._id, 1, undefined, {
		cause: { origin: "chest" },
	});
	const box = await createMysterybox(sam, {
		itemIds: [copyId, String(other?._id), String(hatId)],
		message: "",
		name: "Box",
		priceCents: 900,
	});
	expect(await die()).toBe(2);
	expect((await MysteryboxModel.findById(box.id).lean())?.status).toBe(
		"cancelled"
	);
	const left = await InventoryItemModel.find({ userId: sam.userId }).lean();
	expect(left.map(({ _id }) => String(_id))).toEqual([String(hatId)]);
	await expectDropped();
});

test("in an open trade: the offer is cancelled", async () => {
	const offer = await sendOffer(sam, {
		message: "",
		myCredits: 0,
		myGems: 0,
		myItems: [copyId],
		partner: String(kim.userId),
		secret: await getOrCreateSecret(kim.userId),
		theirCredits: 0,
		theirGems: 0,
		theirItems: [],
	});
	expect(await die()).toBe(1);
	expect((await TradeOfferModel.findById(offer.id).lean())?.status).toBe(
		"cancelled"
	);
	await expectDropped();
});

test("wrapped as a present: it falls too", async () => {
	await InventoryItemModel.collection.updateOne(
		{ serial },
		{ $set: { wrap: { at: new Date() } } }
	);
	expect(await die()).toBe(1);
	await expectDropped();
});

test("in the collection book: it leaves the book", async () => {
	await slotIntoCollection(sam, copyId);
	expect(await die()).toBe(1);
	expect(await CollectionSlotModel.countDocuments()).toBe(0);
	await expectDropped();
});

test("in a game: it stays with the player", async () => {
	await withTransaction((session) =>
		holdItems(
			sam.userId,
			[copyId],
			{ refId: new mongoose.Types.ObjectId(), refType: "Coinflip" },
			session
		)
	);
	expect(await die()).toBe(0);
	expect(await cardRow(1)).toMatchObject({ serial });
});
