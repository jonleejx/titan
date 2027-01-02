#!/usr/bin/env bun
// Writes CONTRIBUTORS.md (./page.ts) and the people of !credits in game
// (./game.ts) from the list in packages/contracts/src/contributors.ts.
//   bun scripts/contributors/write.ts
import { writeFileSync } from "node:fs";
import { join } from "node:path";

import { creditsData } from "./game";
import { contributorsPage } from "./page";

const ROOT = join(import.meta.dir, "..", "..");
/** Each file and what goes into it. */
export const FILES: [path: string, content: () => string][] = [
	["CONTRIBUTORS.md", contributorsPage],
	[
		"game/tf/addons/sourcemod/scripting/titan-players/credits_data.sp",
		creditsData,
	],
];

if (import.meta.main) {
	for (const [path, content] of FILES) {
		writeFileSync(join(ROOT, path), content());
	}
}
