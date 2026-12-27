import type { SaleRules } from "@hype/contracts/commerce";
import { hasActivePlus } from "@hype/contracts/plus-support";

export type SaleBlock = "ended" | "notYet" | "plus" | "soldOut";

/**
 * Why a player cannot buy `copies` of an item now (#1811, #312), or null when
 * they can. `plusUntil`: when the player's Titan+ ends.
 */
export function saleBlockOf(
	rules: SaleRules | undefined,
	plusUntil: string | null | undefined,
	copies = 1
): SaleBlock | null {
	if (!rules) {
		return null;
	}
	if (rules.left !== null && rules.left < copies) {
		return "soldOut";
	}
	if (rules.endsAt !== null && Date.parse(rules.endsAt) <= Date.now()) {
		return "ended";
	}
	if (rules.startsAt !== null && Date.parse(rules.startsAt) > Date.now()) {
		return "notYet";
	}
	return rules.plusOnly && !hasActivePlus(plusUntil) ? "plus" : null;
}
