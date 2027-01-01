// The mini hats sit on every pet (#6858): not sunk in, not in the air. The
// heights are measured on the models by tools/tf-assets/pet_hats.py, which has
// the game's files; this compares them with pets.cfg. `bun run game:test`.
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import heights from "./pet-hat-heights.json";

/** Part of the hat's width that the pet may reach into it: in the middle, and
 *  at one side (a seal's snout, a horn). */
const DEEPEST_MIDDLE = 0.55;
const DEEPEST_SIDE = 0.75;
/** The gap below the whole hat: in the first frame, and in any other. */
const WIDEST_GAP = 0.1;
const WIDEST_GAP_MOVING = 0.3;

const SETTINGS = [
	"model",
	"anim_idle",
	"anim_walk",
	"hat",
	"hat_on",
	"hat_bone",
	"hat_flip",
] as const;
const PET_BLOCK = /^\t"(\d+)"\n\t\{\n([\s\S]*?)\n\t\}/gm;

/** Each pet's settings, then the height of the model in the middle of the hat,
 *  of its highest point, and the lowest of that in all frames. */
const measured = new Map(
	Object.entries(heights).map(([id, line]) => {
		const parts = line.split(" | ");
		const [middle, top, lowestTop] = parts
			.splice(SETTINGS.length)
			.map((height) => (height === "none" ? null : Number(height)));
		return [id, { lowestTop, middle, settings: parts.join(" | "), top }];
	})
);

const config = readFileSync(
	join(import.meta.dir, "../../game/tf/addons/sourcemod/configs/pets.cfg"),
	"utf8"
).replaceAll("\r\n", "\n");

const settingsOf = (block: string) =>
	SETTINGS.map(
		(key) =>
			block.match(new RegExp(`^\\t\\t"${key}"\\s+"([^"]*)"`, "m"))?.[1] ?? ""
	);

test("the hats of every pet are measured where pets.cfg puts them", () => {
	const pets = [...config.matchAll(PET_BLOCK)];
	expect(pets.length).toBeGreaterThan(100);
	const stale = pets
		.filter(
			([, id = "", block = ""]) =>
				measured.get(id)?.settings !== settingsOf(block).join(" | ")
		)
		.map(([, id]) => id);
	// Not empty: python tools/tf-assets/pet_hats.py --only <these numbers>
	expect(stale).toEqual([]);
	expect(measured.size).toBe(pets.length);
});

test("no hat is sunk into its pet or floats above it", () => {
	const wrong = [...measured]
		.filter(
			([, { lowestTop, middle, top }]) =>
				(middle ?? 0) > DEEPEST_MIDDLE ||
				(top ?? 9) > DEEPEST_SIDE ||
				(top ?? -9) < -WIDEST_GAP ||
				(lowestTop ?? -9) < -WIDEST_GAP_MOVING
		)
		.map(([id]) => id);
	expect(wrong).toEqual([]);
});
