import type { PresetLoadouts } from "@hype/contracts/tf2-creations/index";
import type { WeaponLoadout } from "@hype/contracts/weapon-loadout";

import type { LoadoutPresetsResponse } from "@/components/inventory/types";
import type { LoadoutStart } from "@/components/inventory/use-loadout-start";
import { apiGet } from "@/lib/api";

/**
 * The signed-in player's own answers for the first HTML (#3116), never from a
 * shared cache. One that fails is left out: the browser asks for it.
 */
export async function readLoadoutStart(): Promise<LoadoutStart> {
	const kept = apiGet<WeaponLoadout>("/api/inventory/loadout/weapons").catch(
		() => undefined
	);
	const presets = await apiGet<LoadoutPresetsResponse>(
		"/api/inventory/loadout/presets"
	).catch(() => undefined);
	const [weapons, worn] = await Promise.all([
		kept,
		presets
			? apiGet<PresetLoadouts>(
					`/api/tf2/creations/loadouts/active/presets/${presets.activePreset}`
				).catch(() => undefined)
			: undefined,
	]);
	return { at: Date.now(), presets, weapons, worn };
}
