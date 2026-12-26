// A player as The Hunt shows them (#2407): the look every list of the site
// draws (`PlayerRef`), so a finder, a holder and a winner are never only a name.
import { z } from "zod";

import { flairLoadoutSchema } from "./flair";
import { guildTagRefSchema } from "./guilds";
import type { PlayerRef } from "./stats";
import { titlePlayerSchema, titleRefSchema } from "./titles";

export const huntPersonSchema: z.ZodType<PlayerRef> = titlePlayerSchema.extend({
	birthday: z.boolean().optional(),
	contributor: z
		.object({
			repos: z.array(z.object({ commits: z.number(), repo: z.string() })),
		})
		.nullable()
		.optional(),
	flair: flairLoadoutSchema.nullable().optional(),
	guild: guildTagRefSchema.nullable().optional(),
	title: titleRefSchema
		.extend({ gradient: z.string().optional() })
		.nullable()
		.optional(),
});
export type HuntPerson = PlayerRef;
