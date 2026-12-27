// GET /api/maps/week: the map of the week with its card (titantf/titan#377).
import { heldMap } from "@hype/contracts/held-maps";
import type { MapWeek } from "@hype/contracts/map-week";
import { utcWeek, utcWeekResetsAt } from "@hype/contracts/utc-day";

import { mapCardGroups } from "../../maps/list";
import { weekCard } from "./card";
import { readWeek } from "./pick";

export async function getMapWeek(now = new Date()): Promise<MapWeek> {
	const endsAt = utcWeekResetsAt(now).toISOString();
	const row = await readWeek(utcWeek(now));
	if (!row || heldMap(row.map)) {
		return { endsAt, map: null };
	}
	return { endsAt, map: weekCard(await mapCardGroups(now), row.map) };
}
