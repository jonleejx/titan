"use client";

// The three answers the Loadout page is drawn from (#3116): the presets, the
// kept weapons and the TF2 items of the preset in use. The page reads them on
// the server, so the first HTML has the slots and the class picture. Without
// them the browser asks for all three at once, not one after the other.

import type { PresetLoadouts } from "@hype/contracts/tf2-creations/index";
import type { WeaponLoadout } from "@hype/contracts/weapon-loadout";
import { useQuery } from "@tanstack/react-query";

import { presetQuery } from "@/components/tf2/loadouts/use-preset-loadouts";

import type { LoadoutPresetsResponse } from "./types";
import { LOADOUT_QUERY } from "./use-loadout";
import { WEAPONS_QUERY } from "./use-weapon-loadout";

export interface LoadoutStart {
	/** When the server read them, in milliseconds: old ones are read again. */
	at: number;
	/** Undefined when that read failed: the browser asks again. */
	presets: LoadoutPresetsResponse | undefined;
	weapons: WeaponLoadout | undefined;
	/** The TF2 items of the preset in use. */
	worn: PresetLoadouts | undefined;
}

/** The player's presets, with the reads of their first card on their way. */
export function useLoadoutStart(start?: LoadoutStart) {
	const initialDataUpdatedAt = start?.at;
	const query = useQuery({
		...LOADOUT_QUERY,
		initialData: start?.presets,
		initialDataUpdatedAt,
	});
	useQuery({
		...WEAPONS_QUERY,
		initialData: start?.weapons,
		initialDataUpdatedAt,
	});
	const active = query.data?.activePreset;
	useQuery({
		...presetQuery(active ?? 0),
		enabled: active !== undefined,
		// Only for the preset that was in use then.
		initialData:
			active === start?.presets?.activePreset ? start?.worn : undefined,
		initialDataUpdatedAt,
	});
	return query;
}
