// Listed consumables get their corrected shop text once; a text staff wrote stays.
import { expect, test } from "bun:test";

import { StoreItemModel } from "@hype/db";

import { CONSUMABLE_TEXT_FIXES, fixConsumableTexts } from "./consumable-texts";
import { makeItem, setupInventoryDatabase } from "./inventory.fixtures";

setupInventoryDatabase();

const description = async (id: unknown) =>
	(await StoreItemModel.findById(id, { description: 1 }).lean())?.description;

test("each old text is replaced once; a staff edit stays", async () => {
	const items = await Promise.all(
		CONSUMABLE_TEXT_FIXES.map((fix) =>
			makeItem({
				description: fix.from,
				function: fix.function,
				type: "Consumable",
			})
		)
	);
	const edited = await makeItem({
		description: "Staff text.",
		function: "Item_GlowingDust",
		quality: "Titanium",
		type: "Consumable",
	});
	expect(await fixConsumableTexts()).toBe(CONSUMABLE_TEXT_FIXES.length);
	const texts = await Promise.all(items.map((item) => description(item._id)));
	expect(texts).toEqual(CONSUMABLE_TEXT_FIXES.map((fix) => fix.to));
	expect(await description(edited._id)).toBe("Staff text.");
	expect(await fixConsumableTexts()).toBe(0);
});
