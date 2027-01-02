// An export names a copy in many rows besides the inventory's. While the copy
// is a present (#1351) somebody else wrapped, none of them says which item it
// is; an open copy and the player's own present are told as before (#6448).
import {
	afterAll,
	beforeAll,
	describe,
	expect,
	setDefaultTimeout,
	test,
} from "bun:test";

import {
	clearTestDatabase,
	resetTestDatabase,
	SERVER_TEST_DB_URL,
} from "../../../testing/db";

process.env.DATABASE_URL = SERVER_TEST_DB_URL;
process.env.JOBS_ENABLED = "false";

const {
	BankItemModel,
	BirthdayGiftModel,
	CoinflipItemModel,
	FoundEntryModel,
	InventoryItemModel,
	ItemDropModel,
	ItemHistoryModel,
	LiveTradeModel,
	mongoose,
	MysteryboxItemModel,
	TradeItemModel,
	TradePostModel,
} = await import("@hype/db");
const { auth } = await import("../../../services");
const { createProfileUser } = await import("../../../testing/session-users");
const { buildAccountExport } = await import("./export");

setDefaultTimeout(60_000);

const newId = () => new mongoose.Types.ObjectId();

let seq = 0;
async function makeUser() {
	seq += 1;
	const user = await createProfileUser(
		{ auth },
		{
			name: `presents-${seq}`,
			role: "user",
			steamId: String(76_561_198_660_000_000n + BigInt(seq)),
		}
	);
	return { ...user, _id: new mongoose.Types.ObjectId(user.id) };
}

const exportOf = (user: { id: string; steamId: string }) =>
	buildAccountExport({
		createdAt: null,
		name: "exporter",
		role: "user",
		steamId: user.steamId,
		userId: user.id,
	});

beforeAll(async () => {
	await resetTestDatabase();
});

afterAll(async () => {
	await clearTestDatabase();
	await mongoose.disconnect();
});

describe("a present in an export", () => {
	test("is not told by the rows that name its copy", async () => {
		const [user, other] = [await makeUser(), await makeUser()];
		const [me, them] = [user._id, other._id];
		const at = new Date();
		const mine = { steamId: user.steamId, userId: me };
		/** One wrapped by somebody else, one by the player, one unwrapped. */
		const copies = [
			{ by: them, id: newId(), itemId: newId(), open: false, serial: 7001 },
			{ by: me, id: newId(), itemId: newId(), open: false, serial: 7002 },
			{ by: them, id: newId(), itemId: newId(), open: true, serial: 7003 },
		];
		await InventoryItemModel.collection.insertMany(
			copies.map(({ by, id, itemId, open, serial }) => ({
				...mine,
				_id: id,
				itemId,
				quantity: 1,
				serial,
				...(open ? {} : { wrap: { at, by } }),
			}))
		);
		await ItemHistoryModel.collection.insertMany(
			copies.flatMap(({ by, itemId, open, serial }) => {
				const entry = { at, itemId, location: "inventory", serial };
				return [
					{ ...entry, event: "wrapped", holderId: by, seq: 1, userIds: [by] },
					{
						...entry,
						event: "traded",
						fromUserId: them,
						holderId: me,
						seq: 2,
						toUserId: me,
						userIds: [them, me],
					},
					...(open
						? [
								{
									...entry,
									event: "unwrapped",
									holderId: me,
									seq: 3,
									toUserId: me,
									userIds: [me],
								},
							]
						: []),
					// The player had it before: an export lists what they gave away.
					{
						...entry,
						event: "traded",
						fromUserId: me,
						holderId: them,
						seq: 0,
						toUserId: them,
						userIds: [me, them],
					},
				];
			})
		);
		await ItemDropModel.collection.insertMany(
			copies.map(({ itemId, serial }) => ({
				...mine,
				createdAt: at,
				how: "gift",
				itemId,
				notable: true,
				quality: "Common",
				serial,
			}))
		);
		await FoundEntryModel.collection.insertMany(
			copies.map(({ id, itemId }) => ({
				...mine,
				createdAt: at,
				itemId,
				method: "gift",
				ref: { id: String(id), kind: "item" },
			}))
		);
		await TradeItemModel.collection.insertMany(
			copies.map(({ id, itemId, serial }) => ({
				agreed: { quantity: 1 },
				inventoryItemId: id,
				itemId,
				ownerId: me,
				ownerSteamId: user.steamId,
				serial,
				tradeId: newId(),
			}))
		);
		await TradePostModel.collection.insertOne({
			...mine,
			code: "present-post",
			has: copies.map(({ id, itemId }) => ({ inventoryItemId: id, itemId })),
			hasItemIds: copies.map(({ itemId }) => itemId),
			itemIds: copies.map(({ itemId }) => itemId),
			status: "open",
		});

		const file = await exportOf(user);
		expect(file.failed).toEqual([]);
		for (const name of [
			"store_inventory",
			"item_history",
			"item_drops",
			"found_entries",
			"trade_items",
			"trade_posts",
		]) {
			const text = JSON.stringify(file.collections[name]?.rows ?? []);
			const told = copies.map(({ itemId }) => text.includes(String(itemId)));
			expect([name, ...told]).toEqual([name, false, true, true]);
		}
		// The rows themselves stay.
		expect(file.collections.item_drops?.count).toBe(3);
		expect(file.collections.item_history?.count).toBe(3);
		expect(file.collections.trade_items?.count).toBe(3);
		expect(file.collections.trade_posts?.rows[0]?.has).toHaveLength(3);
	});

	test("is not told by a game, a gift or a live trade that had it", async () => {
		const [user, other] = [await makeUser(), await makeUser()];
		const [me, them] = [user._id, other._id];
		const at = new Date();
		const mine = { steamId: user.steamId, userId: me };
		const stakes = [
			{ by: them, id: newId(), itemId: newId(), name: "Hidden Hat" },
			{ by: me, id: newId(), itemId: newId(), name: "Known Hat" },
		];
		await BankItemModel.collection.insertMany(
			stakes.map(({ by, id, itemId }, i) => ({
				...mine,
				_id: id,
				deleted: false,
				itemId,
				locked: true,
				serial: 7101 + i,
				sourceInventoryItemId: newId(),
				wrap: { at, by },
			}))
		);
		await CoinflipItemModel.collection.insertMany(
			stakes.map(({ id, itemId, name }) => ({
				...mine,
				bankItemId: id,
				coinflipId: newId(),
				name,
				price: 500,
				storeItemId: itemId,
			}))
		);
		await MysteryboxItemModel.collection.insertMany(
			stakes.map(({ id, itemId }) => ({
				...mine,
				bankItemId: id,
				boxId: newId(),
				itemId,
			}))
		);
		await BirthdayGiftModel.collection.insertOne({
			birthdayYear: 2026,
			items: stakes.map(({ by, itemId }) => ({
				inventoryItemId: newId(),
				itemId,
				quantity: 1,
				wrap: { at, by },
			})),
			receiverId: them,
			receiverSteamId: other.steamId,
			senderId: me,
			senderSteamId: user.steamId,
			state: "opened",
		});
		await LiveTradeModel.collection.insertOne({
			bluId: them,
			createdAt: at,
			looks: { [String(newId())]: "look-of-an-item" },
			open: false,
			redId: me,
		});

		const file = await exportOf(user);
		expect(file.failed).toEqual([]);
		for (const name of [
			"bank",
			"birthday_gifts",
			"coinflip_items",
			"mysterybox_items",
		]) {
			const text = JSON.stringify(file.collections[name]?.rows ?? []);
			const told = stakes.map(({ itemId }) => text.includes(String(itemId)));
			expect([name, ...told]).toEqual([name, false, true]);
		}
		const all = JSON.stringify(file);
		expect(all).toContain("Known Hat");
		expect(all).not.toContain("Hidden Hat");
		expect(file.collections.live_trades?.count).toBe(1);
		expect(all).not.toContain("look-of-an-item");
	});
});
