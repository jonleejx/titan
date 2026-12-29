// Which copy is used up when the player did not pick one: a card of a set
// craft, a consumable in game.
import { endCopy } from "./item-gateway";
import type { ItemEnd } from "./item-history";
import type { ClientSession, Id } from "./items";
import { sortSpec } from "./sort";
import { NOT_WRAPPED } from "./wrapped";

/**
 * Uses up one copy of an item, or null without one: a plain copy that is not in
 * `traded` (./auto-slot-rules.ts `tradedCopies`) when there is one, so the use
 * does not break a trade. Then the others, a plain one before a Shiny one,
 * favourites last. Never a wrapped present (#1351).
 */
export async function endSpareCopy(
	userId: Id,
	itemId: Id,
	traded: ReadonlySet<string>,
	end: ItemEnd,
	session: ClientSession
) {
	const mine = { itemId, userId, ...NOT_WRAPPED };
	const spare = {
		...mine,
		_id: { $nin: [...traded] },
		favourite: { $ne: true },
		shiny: { $ne: true },
	};
	return (
		(await endCopy(spare, end, session, sortSpec(["_id", 1]))) ??
		(await endCopy(
			mine,
			end,
			session,
			sortSpec(["favourite", 1], ["shiny", 1], ["_id", 1])
		))
	);
}
