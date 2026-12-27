// The loadout picker for consumables (#3235): copies that differ only in their
// level are one tile with a count, special ones a tile each, and the check mark
// is on the stack whichever of its copies the slot holds.
import { expect, test } from "@playwright/test";

import { ROLE_USERS } from "../env";
import { clickUntil } from "../flows/helpers";
import { SLOW } from "../social-proof/kit";
import { inDatabase } from "../two-step/kit";
import { dialogWith, enter, shoot } from "./kit";

const PLAIN = 40;
/** The slot "Consumable 1". */
const SLOT = 1;
/** Their Sandviches: plain ones of many levels, a Shiny and a named one. */
const GIVE = `
	const { grantItems } = await import("./src/services/inventory/testing");
	const owner = { steamId: user.steamId, userId: String(user._id) };
	const item = await db.StoreItemModel.findOne({ name: "Sandvich" });
	await db.InventoryItemModel.deleteMany({ itemId: item._id, userId: user._id });
	const ids = await grantItems(owner, item._id, ${PLAIN + 2});
	const special = [
		{ shiny: true },
		{ customName: { at: new Date(), text: "Lucky lunch" } },
	];
	for (const [at, _id] of ids.entries()) {
		await db.InventoryItemModel.collection.updateOne(
			{ _id },
			{ $set: { level: 1 + at, ...special[at - ${PLAIN}] } }
		);
	}
	console.log("newest=" + ids[${PLAIN - 1}]);
`;
const NEWEST = /newest=([0-9a-f]{24})/u;

test("plain copies of a consumable are one tile (#3235)", async ({
	browser,
}) => {
	test.setTimeout(240_000);
	const { api, context, page } = await enter(browser, "user2");
	const said = inDatabase("give Sandviches", GIVE, { KEY: ROLE_USERS.user2 });
	const inventoryId = NEWEST.exec(said)?.[1];
	const { body } = await api.get<{ activePreset: number }>(
		"/api/inventory/loadout"
	);
	const equipped = await api.send(
		"PUT",
		`/api/inventory/loadout/${body.activePreset}/${SLOT}`,
		{ inventoryId }
	);
	expect(equipped.status).toBe(200);

	await page.goto("/loadout");
	const picker = dialogWith(page, "Select item to equip");
	await clickUntil(
		page.getByRole("button", { name: /^Consumable 1\b/u }).first(),
		picker
	);
	const tiles = picker.getByRole("listitem").filter({ hasText: "Sandvich" });
	await expect(tiles.first()).toBeVisible(SLOW);
	const stack = tiles.filter({ hasText: `x${PLAIN}` });
	await expect(stack).toHaveCount(1);
	await expect(stack).not.toContainText("Level");
	await expect(stack.getByRole("button")).toHaveAttribute(
		"aria-pressed",
		"true"
	);
	await expect(picker.locator('li [aria-pressed="true"]')).toHaveCount(1);
	for (const level of [PLAIN + 1, PLAIN + 2]) {
		await expect(
			picker.getByRole("listitem").filter({ hasText: `Level ${level}` })
		).toHaveCount(1);
	}
	await shoot(page, "3235-consumables", stack);
	await context.close();
});
