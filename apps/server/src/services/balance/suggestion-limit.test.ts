// The limit of open suggestions per player, for suggestions sent together.
import { expect, test } from "bun:test";
import { BalanceSuggestionModel } from "@hype/db";

import { makeUser, race, setupTestDb } from "../commerce/test-helpers";
import { createSuggestion, suggestionPlaces } from "./suggestions";

setupTestDb("balance_suggestion_limit");

test("different suggestions of one player at the same moment keep the limit", async () => {
	const userId = await makeUser();
	const actor = { id: String(userId), role: "user", steamId: null };
	const { failed, ok } = await race(5, (i) =>
		createSuggestion(actor, "x1000", {
			attributes: [
				{ name: "fire rate bonus", value: "0.4" },
				{ name: "damage bonus", value: String(5 + i) },
			],
			base: 0,
			id: "tf_weapon_bat",
			reason: "It is too strong",
		})
	);
	expect(ok).toHaveLength(3);
	expect(failed).toHaveLength(2);
	for (const error of failed) {
		expect(error).toMatchObject({ code: "BALANCE_OPEN_LIMIT", status: 409 });
	}
	expect(await BalanceSuggestionModel.countDocuments({ userId })).toBe(3);
	expect(await suggestionPlaces(actor)).toEqual({ max: 3, open: 3 });
});
