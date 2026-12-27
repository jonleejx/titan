// The card of the map of the week (titantf/titan#377, #3176): the picked map
// may be updated on our servers during its week.
import { type MapSummary, mapSummarySchema } from "@hype/contracts/maps";

import type { MapCardGroup } from "../../maps/list";

/**
 * The card of the map picked as `name`: its current version, with the numbers
 * of all versions as in the list. An old version our servers still have in
 * rotation, and a newer one they do not have yet, keep their own card: that is
 * the version somebody picked.
 */
export function weekCard(
	groups: readonly Pick<MapCardGroup, "family" | "item">[],
	name: string
): MapSummary | null {
	const wanted = name.toLowerCase();
	for (const { family, item } of groups) {
		const picked = family.find(({ map }) => map.name.toLowerCase() === wanted);
		if (picked) {
			const keepsOwn =
				picked.state === "newer" ||
				(picked.state === "old" && picked.map.rotationServers > 0);
			return keepsOwn ? picked.map : mapSummarySchema.parse(item);
		}
	}
	return null;
}
