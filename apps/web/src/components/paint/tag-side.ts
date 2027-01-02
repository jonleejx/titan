// The side of the player's name a name tag shows on, for a preview of it.
import {
	isBackMade,
	NAME_TAG_SLOT,
	type NameSlot,
} from "@hype/contracts/name-tags";

/**
 * Where the tag `itemName` shows: in the name tag slot it is worn in, of the
 * loadout slots `worn`. One that is not worn, or worn in both, shows where it
 * was made for.
 */
export function tagSideOf(itemName: string, worn: readonly number[]): NameSlot {
	const back = worn.includes(NAME_TAG_SLOT.back);
	const front = worn.includes(NAME_TAG_SLOT.front);
	if (back === front) {
		return isBackMade(itemName) ? "back" : "front";
	}
	return back ? "back" : "front";
}
