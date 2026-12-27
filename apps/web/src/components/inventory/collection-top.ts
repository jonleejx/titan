// What the top of a collection page says (#3152). The server reads it for the
// first HTML; the browser works it out again from the whole book.
import type { CollectionResponse } from "@hype/contracts/inventory";

import type { CollectorSet } from "@/components/progression/level-badge-model";

import { visibleSections } from "./constants";
import { canTakeOut } from "./take-out-model";

export interface CollectionTop
	extends Pick<CollectionResponse, "count" | "owner" | "percent" | "total"> {
	/** Something in it can come out again. */
	canTakeOut: boolean;
	/** How full each section is, for the collector level. */
	sets: CollectorSet[];
}

/** The few numbers of the top, without the long list of items. */
export function collectionTop({
	count,
	owner,
	percent,
	sections,
	total,
}: CollectionResponse): CollectionTop {
	const shown = visibleSections(sections);
	return {
		canTakeOut: canTakeOut(shown),
		count,
		owner,
		percent,
		sets: shown.map((section) => ({
			owned: section.count,
			total: section.total,
		})),
		total,
	};
}
