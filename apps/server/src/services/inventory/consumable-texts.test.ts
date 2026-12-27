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

test("an old text with real or escaped line breaks is replaced too", async () => {
	const fix = CONSUMABLE_TEXT_FIXES.find(
		(entry) => entry.function === "Item_GlowingDust"
	);
	const breaks = ["\n \n", "\r\n \r\n", "\\r\\n \\r\\n", "\\n\\n"];
	const items = await Promise.all(
		breaks.map((lineBreak, index) =>
			makeItem({
				description: `Rumored to cast the user with a bright glow.${lineBreak}Effect expires on disconnect or when !light is entered.`,
				function: "Item_GlowingDust",
				name: `Glowing Dust ${index}`,
				type: "Consumable",
			})
		)
	);
	expect(await fixConsumableTexts()).toBe(breaks.length);
	const texts = await Promise.all(items.map((item) => description(item._id)));
	expect(texts).toEqual(breaks.map(() => fix?.to));
	expect(await fixConsumableTexts()).toBe(0);
});
