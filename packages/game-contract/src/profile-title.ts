// Game contract: the title a player wears, `title` of the `profile` section
// (./foundation.ts).
import { z } from "zod";

/** How a title looks in game. */
const TitleLookSchema = z.object({
	color: z.string(),
	gradient: z.string().optional(),
	name: z.string(),
	size: z.number().int().min(75).max(150).optional(),
	still: z.literal(true).optional(),
	unusual: z.string().optional(),
});

/**
 * The title the player wears (Loadout > Title): it floats over their head
 * and never shows in chat (#945, #1241). `name` is "" without one,
 * `color` is the tag's RRGGBB, `xpBoostPct` the holder's XP bonus in
 * percent on top of every other boost (0 = none). `gradient` is the
 * title's gradient (#1343, contracts/title-gradient.ts), "<sweep|pulse>
 * <seconds> <RRGGBB>..." with every stop lifted to read on black, "" or
 * absent for a solid title. `unusual` is the effect of an Unusual title
 * (#1449), "<hat|taunt|weapon> <particle system>", absent without one.
 * The styles of the worn copy (#1678) are already in it: `name` ends with
 * the level it shows ("Architect Lv 5"), and `still` is only there, always
 * true, when the owner stopped the title's colours: `gradient` is absent
 * then.
 * `size` is the size of a resized title (#1676) in percent of the normal
 * one, absent at 100; it scales the title on top of the player's size.
 */
export const ProfileTitleSchema = TitleLookSchema.extend({
	/**
	 * The titles single classes have of their own (#6957), by `classType` "1"
	 * to "9"; absent when none has. A class that is there shows that title and
	 * nothing of the shared one, also when its `name` is "". Every other class
	 * shows the shared title.
	 */
	classes: z.record(z.string(), TitleLookSchema).optional(),
	xpBoostPct: z.number().int().min(0),
});
