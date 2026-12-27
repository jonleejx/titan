// The loadout picker's answer keeps every colour of a name tag (#1534): the
// name is plain for reading and searching, `colouredName` draws the previews.
// Copies that differ are a tile each, with what each of them has (#1621); the
// level of a consumable does not tell two apart (#3235).
import { expect, setDefaultTimeout, test } from "bun:test";
import { tileKey } from "@hype/contracts/copy-key";
import { runsOfTag, tagFromItem } from "@hype/contracts/name-tags";
import { InventoryItemModel, LoadoutSlotModel } from "@hype/db";
import { LOADOUT_SLOTS } from "./catalog";
import {
	currentOwner,
	makeItem,
	setupInventoryDatabase,
} from "./inventory.fixtures";
import { equipItem } from "./loadout";
import { loadoutOptions } from "./loadout-options";
import { getLoadout } from "./loadout-read";
import { grantItems } from "./testing";

setDefaultTimeout(60_000);
setupInventoryDatabase();

test("a multi-colour name tag reaches the preview with every colour", async () => {
	const owner = currentOwner();
	const tag = await makeItem({
		function: "FFFFFF",
		name: "Name Tag: #5773f1B#6073efl#6a74eea#7374ecc#7c74eak #8575e9K#8e75e7n#9875e5i#a176e4g#aa76e2h#b476e0t",
		type: "Name Tag",
	});
	await grantItems(owner, tag._id);

	const [option] = await loadoutOptions(owner.userId, "Name Tag");
	if (!option) {
		throw new Error("the tag is not offered");
	}
	expect(option.name).toBe("Name Tag: Black Knight");
	const runs = runsOfTag(tagFromItem(option));
	expect(runs.map((run) => run.text).join("")).toBe("Black Knight");
	expect(runs.map((run) => run.color)).toEqual([
		"5773f1",
		"6073ef",
		"6a74ee",
		"7374ec",
		"7c74ea",
		"8575e9",
		"8e75e7",
		"9875e5",
		"a176e4",
		"aa76e2",
		"b476e0",
	]);
});

/** Four copies of one tag: levels 3, 42 and 42, and a present. */
async function fourTags() {
	const owner = currentOwner();
	const tag = await makeItem({
		function: "FFFFFF",
		name: "Name Tag: Arcade",
		type: "Name Tag",
	});
	const ids = await grantItems(owner, tag._id, 4);
	const set = (at: number, fields: Record<string, unknown>) =>
		InventoryItemModel.collection.updateOne({ _id: ids[at] }, { $set: fields });
	await set(0, { level: 3 });
	await set(1, { level: 42 });
	await set(2, { favourite: true, level: 42 });
	await set(3, { level: 50, wrap: { at: new Date() } });
	return { ids: ids.map(String), owner, tag };
}

test("copies that differ are a tile each, copies that are alike share one (#1621)", async () => {
	const { ids, owner } = await fourTags();
	const options = await loadoutOptions(owner.userId, "Name Tag");
	expect(
		options.map(({ count, favourite, id, level }) => [
			id,
			level,
			count,
			favourite,
		])
	).toEqual([
		[ids[1], 42, 2, true],
		[ids[0], 3, 1, false],
	]);
	// "Newest first" goes by the newest copy of a stack.
	expect(options[0]?.addedAt).toBe(
		new InventoryItemModel({ _id: ids[2] })._id.getTimestamp().toISOString()
	);
	// A copy never shows the range its item rolls in.
	expect(options.map((option) => option.levelRange)).toEqual([null, null]);
});

test("Unusual copies come before the plain ones, rarer items too (#1724)", async () => {
	const owner = currentOwner();
	const type = "Player Title";
	const rare = await makeItem({ name: "Title: A", quality: "Divine", type });
	const common = await makeItem({ name: "Title: B", quality: "Common", type });
	await grantItems(owner, rare._id);
	const [plain, unusual] = await grantItems(owner, common._id, 2);
	await InventoryItemModel.updateOne(
		{ _id: unusual },
		{ $set: { unusual: 13 } }
	);
	const options = await loadoutOptions(owner.userId, type);
	expect(options.map(({ id, name }) => [name, id === String(plain)])).toEqual([
		["Title: B", false],
		["Title: A", false],
		["Title: B", true],
	]);
	expect(options[0]?.id).toBe(String(unusual));
});

test("a slot keeps the copy that was picked, and shows its level (#1621)", async () => {
	const { ids, owner, tag } = await fourTags();
	const FRONT = 3;
	const shown = async () =>
		(await getLoadout(owner.userId)).presets[0]?.slots.find(
			(one) => one.slot === FRONT
		)?.item;
	const [low = "", high = ""] = ids;
	expect((await equipItem(owner, high, 0, FRONT)).item).toMatchObject({
		level: 42,
	});
	expect(await shown()).toMatchObject({ itemId: String(tag._id), level: 42 });

	// Gone, or a slot from before it was kept: another copy of the item.
	await InventoryItemModel.deleteOne({ _id: high });
	expect(await shown()).toMatchObject({ level: 3 });
	await equipItem(owner, low, 0, FRONT);
	await LoadoutSlotModel.updateMany({}, { $unset: { inventoryId: 1 } });
	expect(await shown()).toMatchObject({ level: 3 });
});

/** Copies of a new item of `type`, one for each set of fields. */
async function copiesOf(type: string, copies: Record<string, unknown>[]) {
	const owner = currentOwner();
	const item = await makeItem({ name: "Test Ticket", type });
	const ids = await grantItems(owner, item._id, copies.length);
	await Promise.all(
		ids.map((_id, at) =>
			InventoryItemModel.collection.updateOne({ _id }, { $set: copies[at] })
		)
	);
	return { ids: ids.map(String), owner };
}

test("a consumable's levels share a tile, special copies stay apart (#3235)", async () => {
	const { ids, owner } = await copiesOf("Consumable", [
		{ level: 3 },
		{ level: 42 },
		{ level: 7, unusual: 13 },
		{ level: 7, shiny: true },
		{ level: 7, strange: { kills: 0 } },
		{ customName: { at: new Date(), text: "Lucky" }, level: 7 },
		{ level: 3 },
	]);
	const options = await loadoutOptions(owner.userId, "Consumable");
	const tiles = new Map(options.map((one) => [one.id, one]));
	expect(options).toHaveLength(5);
	// The oldest copy stands for the stack, which has no level of its own.
	expect(tiles.get(ids[0] ?? "")).toMatchObject({ count: 3, level: null });
	for (const id of ids.slice(2, 6)) {
		expect(tiles.get(id)).toMatchObject({ count: 1, level: 7 });
	}
});

test("a stack of one level keeps that level (#3235)", async () => {
	const { owner } = await copiesOf("Consumable", [{ level: 5 }, { level: 5 }]);
	expect(await loadoutOptions(owner.userId, "Consumable")).toMatchObject([
		{ count: 2, level: 5 },
	]);
});

test("the slot's copy is on one tile, whichever copy it is (#3235)", async () => {
	const tileOfSlot = async (type: string, slot: number, at: number) => {
		const { ids, owner } = await copiesOf(type, [
			{ level: 3 },
			{ level: 42 },
			{ level: 50 },
		]);
		const { item } = await equipItem(owner, ids[at] ?? "", 0, slot);
		const options = await loadoutOptions(owner.userId, type);
		const worn = options.filter(
			(one) => item && tileKey(one) === tileKey(item)
		);
		return {
			tiles: options.length,
			worn: worn.map(({ id }) => ids.indexOf(id)),
		};
	};
	const consumable = LOADOUT_SLOTS.find((s) => s.category === "Consumable");
	const first = consumable?.slot ?? -1;
	expect(await tileOfSlot("Consumable", first, 0)).toEqual({
		tiles: 1,
		worn: [0],
	});
	await InventoryItemModel.deleteMany({});
	expect(await tileOfSlot("Consumable", first, 1)).toEqual({
		tiles: 1,
		worn: [0],
	});
	await InventoryItemModel.deleteMany({});
	// A worn item keeps a tile per level (#1621).
	expect(await tileOfSlot("Name Tag", 3, 1)).toEqual({ tiles: 3, worn: [1] });
});
