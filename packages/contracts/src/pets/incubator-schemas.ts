// The answers and bodies of ./incubator-api as schemas (#5430), for the route
// docs and the body checks. `INCUBATOR_SCHEMAS_MATCH_TYPES` fails the type check
// when the two differ.
import { z } from "zod";

import { itemDefSchema } from "../inventory-schemas";
import { bredEggSchema } from "./breeding-schemas";
import type {
	PetIncubatorResponse,
	StartEggRequest,
	StartEggResponse,
	TakeEggBackResponse,
} from "./incubator-api";
import { SPECIAL_EGG_KEYS } from "./special-eggs";

const startedEggSchema = z.object({
	contract: z
		.object({
			description: z.string(),
			name: z.string(),
			tasks: z.array(
				z.object({
					description: z.string(),
					goal: z.number(),
					progress: z.number(),
				})
			),
		})
		.nullable(),
	egg: z.enum(SPECIAL_EGG_KEYS),
	id: z.string(),
	item: itemDefSchema,
	ready: z.boolean(),
	readyAt: z.string().nullable(),
	startedAt: z.string(),
});

export const petIncubatorResponseSchema = z.object({
	bred: bredEggSchema.nullable(),
	contract: startedEggSchema.nullable(),
	incubator: startedEggSchema.nullable(),
	now: z.string(),
	waiting: z.array(
		z.object({
			count: z.number(),
			egg: z.enum(SPECIAL_EGG_KEYS),
			id: z.string(),
			item: itemDefSchema,
		})
	),
});

export const startEggRequestSchema = z.object({
	eggId: z.string().regex(/^[0-9a-f]{24}$/i),
});

export const startEggResponseSchema = z.object({ egg: startedEggSchema });

export const takeEggBackResponseSchema = z.object({ eggId: z.string() });

type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : never) : never;

/** Compile-time proof that every schema has exactly the fields of its type. */
export const INCUBATOR_SCHEMAS_MATCH_TYPES: [
	Same<z.infer<typeof petIncubatorResponseSchema>, PetIncubatorResponse>,
	Same<z.infer<typeof startEggRequestSchema>, StartEggRequest>,
	Same<z.infer<typeof startEggResponseSchema>, StartEggResponse>,
	Same<z.infer<typeof takeEggBackResponseSchema>, TakeEggBackResponse>,
] = [true, true, true, true];
