// Which copies of one item may share a tile (#1621). No zod here: client
// bundles import this file.
import { CONSUMABLE_TYPE } from "./consumable-kinds";
import type { ItemCopyView } from "./item-copy";

/**
 * Two copies of an item with the same key look the same and are worth the same
 * to a player: same level, effect, Shiny mark, paint, wear, size, styles, head, own name
 * and text and Strange count (#1358), and the same pet in every detail (#1608).
 * The serial and who gave it are not part of it.
 */
export const copyKey = (copy: ItemCopyView): string =>
	JSON.stringify([
		copy.level ?? null,
		copy.unusual ?? null,
		copy.paint ? [copy.paint.key, copy.paint.spec] : null,
		copy.wear ?? null,
		copy.titleSize?.percent ?? null,
		copy.customName ?? null,
		copy.customText ?? null,
		copy.strange?.kills ?? null,
		copy.styles?.picked ?? [],
		copy.head ?? null,
		copy.pet ?? null,
		Boolean(copy.shiny),
	]);

/**
 * The key of the loadout picker's tiles, for copies of one item. The level of a
 * consumable is left out (#3235): it does nothing, and with a tile per level
 * one kind of ticket filled the list.
 */
export const tileKey = (copy: ItemCopyView & { type: string }): string =>
	copyKey(
		copy.type.includes(CONSUMABLE_TYPE) ? { ...copy, level: null } : copy
	);
