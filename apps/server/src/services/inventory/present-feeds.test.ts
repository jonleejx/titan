// A present (#1351) in the lists that go by item: the drops feed's filters, an
// item's recent moves and the player's own item history do not say what is
// inside it until its new owner unwraps it.
import { describe, expect, test } from "bun:test";
import { PRESENT_NAME } from "@hype/contracts/gift-wrap";
import type { DropsQuery } from "@hype/contracts/item-history";
import { StoreItemModel } from "@hype/db";

import { listItemLedger } from "../commerce/item-ledger";
import { acceptOffer } from "../market/trades";
import { listDrops } from "./drops-views";
import { unwrapItem, wrapItem } from "./gift-wrap";
import { ensureGiftWrapItem, GIFT_WRAP_ID } from "./gift-wrap-item";
import {
	actor,
	giveCopy,
	makePlayer,
	makeStoreItem,
	type Player,
	rowIdOf,
	sendTrade,
	setupHistoryDb,
} from "./history-test-helpers";
import { recentHistory } from "./history-views";

setupHistoryDb();

/**
 * Dana finds three Party Hats and gives two of them to Kim: the middle one as
 * a present, the newest one open.
 */
async function giveHats() {
	const [dana, kim] = [await makePlayer("Dana"), await makePlayer("Kim")];
	await ensureGiftWrapItem();
	const paper = await StoreItemModel.findOne({ legacyId: GIFT_WRAP_ID }).lean();
	if (!paper) {
		throw new Error("no Gift Wrap in the catalog");
	}
	await giveCopy(dana, paper._id);
	const hat = await makeStoreItem({
		name: "Party Hat",
		quality: "Legendary",
		type: "Trail",
	});
	await StoreItemModel.updateOne(
		{ _id: hat._id },
		{ $set: { isTradable: true } }
	);
	const kept = await giveCopy(dana, hat._id);
	const present = await giveCopy(dana, hat._id);
	const open = await giveCopy(dana, hat._id);
	await wrapItem(dana, present.id);
	await acceptOffer(actor(kim), await sendTrade(dana, kim, [present.id]));
	await acceptOffer(actor(kim), await sendTrade(dana, kim, [open.id]));
	return {
		dana,
		itemId: String(hat._id),
		kept: kept.serial,
		kim,
		open: open.serial,
		present: present.serial,
	};
}

const unwrap = async (player: Player, serial: number) => {
	await unwrapItem(player, await rowIdOf(serial));
};

const serialsOf = async (query: DropsQuery, limit = 10) =>
	(await listDrops(query, { limit })).items.map((row) => row.serial);

describe("the drops feed", () => {
	test("a filter by item or quality leaves a present out, without a gap", async () => {
		const { itemId, kept, kim, open, present } = await giveHats();
		expect(await serialsOf({ item: itemId })).toEqual([open, kept]);
		expect(await serialsOf({ quality: "Legendary" })).toEqual([open, kept]);

		// The pages are full, and the last one has no cursor.
		const first = await listDrops({ item: itemId }, { limit: 1 });
		expect(first.items.map((row) => row.serial)).toEqual([open]);
		expect(first.nextCursor).not.toBeNull();
		const second = await listDrops(
			{ item: itemId },
			{ cursor: first.nextCursor ?? "", limit: 1 }
		);
		expect(second.items.map((row) => row.serial)).toEqual([kept]);
		expect(second.nextCursor).toBeNull();

		// The feed itself still has it, as a present.
		const feed = await listDrops({}, { limit: 10 });
		expect(feed.items.map((row) => row.item.name)).toContain(PRESENT_NAME);

		await unwrap(kim, present);
		const all = [open, present, kept];
		expect(await serialsOf({ item: itemId })).toEqual(all);
		expect(await serialsOf({ quality: "Legendary" })).toEqual(all);
	});
});

describe("an item's recent moves", () => {
	test("have a present's moves only once it is open", async () => {
		const { itemId, kim, open, present } = await giveHats();
		const before = await recentHistory(itemId);
		expect(before?.items.map((move) => move.serial)).toEqual([open]);
		expect(before?.movedThisWeek).toBe(1);

		await unwrap(kim, present);
		const after = await recentHistory(itemId);
		expect(after?.items.map((move) => move.serial).sort()).toEqual(
			[open, present].sort()
		);
		expect(after?.movedThisWeek).toBe(2);
	});
});

describe("a player's own item history", () => {
	/** The names of the items in `player`'s entries about one copy. */
	const namesOf = async (player: Player, viewer: Player, serial: number) => {
		const { items } = await listItemLedger(
			String(player.userId),
			{ limit: 50 },
			{ id: String(viewer.userId), role: "user" }
		);
		const rows = items.filter((row) => row.serial === serial);
		return [...new Set(rows.map((row) => `${row.item.name}|${row.item.id}`))];
	};

	test("shows a present they got as a present until it is open", async () => {
		const { dana, itemId, kim, open, present } = await giveHats();
		const hat = `Party Hat|${itemId}`;
		expect(await namesOf(kim, kim, present)).toEqual([`${PRESENT_NAME}|`]);
		expect(await namesOf(kim, kim, open)).toEqual([hat]);
		// Dana wrapped it and knows.
		expect(await namesOf(dana, dana, present)).toEqual([hat]);

		await unwrap(kim, present);
		expect(await namesOf(kim, kim, present)).toEqual([hat]);
	});
});
