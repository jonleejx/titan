// Requests and answers of /api/pets/incubator (#5430). ./special-eggs has the
// rules, ./incubator-schemas the schemas.
//
// Pure types, no zod: web and native import this file.
import type { ItemDef } from "../inventory";
import type { BredEgg } from "./breeding-api";
import type { SpecialEggKey } from "./special-eggs";

/** A hatch contract that runs, with its progress as the server counted it. */
export interface HatchContractProgress {
	description: string;
	name: string;
	tasks: { description: string; goal: number; progress: number }[];
}

/** A special egg that was started. */
export interface StartedEgg {
	/** Its contract; null for an incubator egg. */
	contract: HatchContractProgress | null;
	egg: SpecialEggKey;
	id: string;
	item: ItemDef;
	/** It can hatch now. */
	ready: boolean;
	/** ISO time it can hatch; null while its contract is not finished. */
	readyAt: string | null;
	/** ISO time. */
	startedAt: string;
}

/** Special eggs of one kind that the player has and did not start. */
export interface SpecialEggStock {
	count: number;
	egg: SpecialEggKey;
	/** The copy to start next: `eggId` of `POST /api/pets/incubator`. */
	id: string;
	item: ItemDef;
}

/** `GET /api/pets/incubator`: one place for each kind of egg. */
export interface PetIncubatorResponse {
	/** The egg two pets of the player have. */
	bred: BredEgg | null;
	contract: StartedEgg | null;
	incubator: StartedEgg | null;
	/** ISO time of the server, for the countdowns. */
	now: string;
	/** In the order of SPECIAL_EGG_KEYS. */
	waiting: SpecialEggStock[];
}

/** Body of `POST /api/pets/incubator`. */
export interface StartEggRequest {
	/** Inventory id of the egg. */
	eggId: string;
}

export interface StartEggResponse {
	egg: StartedEgg;
}

/** `POST /api/pets/incubator/:id/take-back`. */
export interface TakeEggBackResponse {
	/** Inventory id of the egg, in the inventory again. */
	eggId: string;
}
