// Trade posts and trade offers (services): a present (#1351) stays one after
// its copy left the inventory for good.
//   bun test apps/server/src/services/market/trade-post-presents.test.ts
import { describe, expect, test } from "bun:test";
import { PRESENT_NAME } from "@hype/contracts/gift-wrap";
import { InventoryItemModel, mongoose, StoreItemModel } from "@hype/db";
import { withTransaction } from "@hype/db/lib/tx";

import { invalidateStoreCatalog } from "../inventory/catalog-cache";
import { holdItems } from "../inventory/holds";
import { endCopy } from "../inventory/item-gateway";
import { awardHeld, returnHeld } from "../inventory/item-gateway-hold";
import { enchantCopy } from "../inventory/item-gateway-upgrade";
import { unwrapCopy, wrapCopy } from "../inventory/item-gateway-wrap";
import { type Actor, toObjectId } from "./common";
import {
	input,
	makeUser,
	offerFrom,
	ownItem,
	setupTradePostDatabase,
} from "./testing/trade-posts";
import { getPostDetail, listBoard } from "./trade-post-list";
import { closePost, createPost } from "./trade-post-write";
import { getOffer } from "./trade-views";

setupTradePostDatabase();

const NAME = "Team Captain";
const PRESENT = { id: "", name: PRESENT_NAME, price: 0 };

/** The posts a search for the item inside finds. */
const found = async (as: Actor | null) =>
	(
		await listBoard(
			{ limit: 20, q: "captain", sort: "bumped" },
			as ? as.userId : null
		)
	).items.map((post) => post.id);

const itemsOn = async (postId: string, as: Actor) =>
	(await getPostDetail(postId, { id: as.userId, isStaff: false })).post.has
		.items;

const wrap = (owner: Actor, inv: string) =>
	withTransaction((session) =>
		wrapCopy(
			inv,
			toObjectId(owner.userId),
			{ id: new mongoose.Types.ObjectId(), type: "InventoryItem" },
			session
		)
	);

const unwrap = (owner: Actor, inv: string) =>
	withTransaction((session) =>
		unwrapCopy(inv, toObjectId(owner.userId), () => null, session)
	);

/** A giveaway takes the copy out of the inventory. */
async function hold(owner: Actor, inv: string) {
	const ref = { refId: new mongoose.Types.ObjectId(), refType: "Giveaway" };
	await withTransaction((session) =>
		holdItems(owner.userId, [inv], ref, session)
	);
	return ref;
}

/** Gives the copy away; the inventory id of the winner's new row. */
async function giveAway(owner: Actor, inv: string, winner: Actor) {
	const ref = await hold(owner, inv);
	const [won] = await withTransaction((session) =>
		awardHeld(ref, winner, session)
	);
	if (!won) {
		throw new Error("Nothing was won");
	}
	return String(won.inventoryId);
}

const destroy = (inv: string) =>
	withTransaction((session) =>
		endCopy({ _id: inv }, { event: "destroyed", via: "deleted" }, session)
	);

/** A post with the hat and a scarf, so it stays up when the hat is gone. */
async function postHat(poster: Actor) {
	const hat = await ownItem(poster, NAME, "Unusual");
	const scarf = await ownItem(poster, "Fancy Scarf", "Strange");
	const post = await createPost(
		poster,
		input({ hasItems: [hat.inv, scarf.inv] })
	);
	return { hat, post };
}

describe("a present that left its owner", () => {
	test("stays one on an old post once somebody won it", async () => {
		const poster = await makeUser("poster");
		const winner = await makeUser("winner");
		const { hat, post } = await postHat(poster);
		expect(await found(null)).toEqual([post.id]);
		await wrap(poster, hat.inv);
		const won = await giveAway(poster, hat.inv, winner);

		const check = async () => {
			for (const reader of [poster, winner]) {
				// biome-ignore lint/performance/noAwaitInLoops: one reader after the other
				const items = await itemsOn(post.id, reader);
				expect(items).toMatchObject([
					{ gone: true, item: PRESENT },
					{ gone: false, item: { name: "Fancy Scarf" } },
				]);
				expect(JSON.stringify(items)).not.toContain(NAME);
			}
			for (const reader of [null, poster, winner]) {
				// biome-ignore lint/performance/noAwaitInLoops: one reader after the other
				expect(await found(reader)).toEqual([]);
			}
		};
		await check();
		// Opening it is the winner's own business: the old post does not tell.
		await unwrap(winner, won);
		await check();
	});

	test("stays one in an old offer once somebody won it", async () => {
		const poster = await makeUser("poster");
		const winner = await makeUser("winner");
		const sender = await makeUser("sender", { credits: 500 });
		const { hat, post } = await postHat(poster);
		await wrap(poster, hat.inv);
		const { id } = await offerFrom(sender, post.id, {
			myCredits: 100,
			theirItems: [hat.inv],
		});
		await giveAway(poster, hat.inv, winner);

		for (const reader of [poster, sender]) {
			// biome-ignore lint/performance/noAwaitInLoops: one reader after the other
			const offer = await getOffer(reader.userId, id);
			expect(offer.partner.items).toMatchObject([
				{ item: PRESENT, serial: null },
			]);
			expect(JSON.stringify(offer)).not.toContain(NAME);
		}
	});

	test("stays one when its next owner gives it away too", async () => {
		const poster = await makeUser("poster");
		const second = await makeUser("second");
		const third = await makeUser("third");
		const { hat, post } = await postHat(poster);
		await wrap(poster, hat.inv);
		const inv = await giveAway(poster, hat.inv, second);
		const next = await createPost(second, input({ hasItems: [inv] }));
		await unwrap(third, await giveAway(second, inv, third));

		expect(await itemsOn(post.id, third)).toMatchObject([
			{ item: PRESENT },
			{ item: { name: "Fancy Scarf" } },
		]);
		expect(await itemsOn(next.id, third)).toMatchObject([{ item: PRESENT }]);
	});

	test("stays one when it was destroyed", async () => {
		const poster = await makeUser("poster");
		const viewer = await makeUser("viewer");
		const { hat, post } = await postHat(poster);
		await wrap(poster, hat.inv);
		await destroy(hat.inv);

		expect(await itemsOn(post.id, viewer)).toMatchObject([
			{ gone: true, item: PRESENT },
			{ gone: false },
		]);
		expect(await found(viewer)).toEqual([]);
	});

	test("stays one when it went up a rarity after the post", async () => {
		const poster = await makeUser("poster");
		const viewer = await makeUser("viewer");
		const { hat, post } = await postHat(poster);
		// A copy on an open post can not be enchanted.
		await closePost(poster, post.id);
		const rarer = await StoreItemModel.create({
			name: NAME,
			parentId: toObjectId(hat.item),
			price: 2000,
			quality: "Mythic",
		});
		invalidateStoreCatalog();
		const enchanted = await withTransaction((session) =>
			enchantCopy(
				{ _id: hat.inv, itemId: hat.item },
				poster.userId,
				{ itemId: rarer._id, paidPrice: 0 },
				session
			)
		);
		expect(enchanted).toBe(true);
		await wrap(poster, hat.inv);

		const ref = await hold(poster, hat.inv);
		expect(await itemsOn(post.id, viewer)).toMatchObject([
			{ item: PRESENT },
			{ item: { name: "Fancy Scarf" } },
		]);
		await withTransaction((session) => awardHeld(ref, viewer, session));
		expect(await itemsOn(post.id, viewer)).toMatchObject([
			{ item: PRESENT },
			{ item: { name: "Fancy Scarf" } },
		]);
	});
});

describe("an item that was opened again", () => {
	test("shows itself when it left the inventory open", async () => {
		const poster = await makeUser("poster");
		const winner = await makeUser("winner");
		const { hat, post } = await postHat(poster);
		await wrap(poster, hat.inv);
		await unwrap(poster, hat.inv);
		const won = await giveAway(poster, hat.inv, winner);
		// Wrapped by its next owner: no news about the old post.
		await wrap(winner, won);

		expect(await itemsOn(post.id, winner)).toMatchObject([
			{ gone: true, item: { name: NAME } },
			{ gone: false },
		]);
		expect(await found(winner)).toEqual([post.id]);
	});

	test("is found again once it came back from a giveaway", async () => {
		const poster = await makeUser("poster");
		const viewer = await makeUser("viewer");
		const { hat, post } = await postHat(poster);
		await wrap(poster, hat.inv);
		const ref = await hold(poster, hat.inv);
		expect(await found(viewer)).toEqual([]);

		await withTransaction((session) => returnHeld(ref, session));
		expect(await InventoryItemModel.exists({ _id: hat.inv })).not.toBeNull();
		expect(await found(viewer)).toEqual([]);

		await unwrap(poster, hat.inv);
		expect(await itemsOn(post.id, viewer)).toMatchObject([
			{ gone: false, item: { name: NAME } },
			{ gone: false },
		]);
		expect(await found(viewer)).toEqual([post.id]);
	});
});
