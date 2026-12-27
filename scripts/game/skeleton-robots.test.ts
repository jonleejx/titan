// The Halloween job "Bone Breaker" asks for robot skeletons: a robot that wears
// the skeleton model counts as one for the player who destroyed it (#3298).
// Static checks of titan-seasonal/halloween.sp. `bun run game:test`.
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const HALLOWEEN = readFileSync(
	join(
		import.meta.dir,
		"..",
		"..",
		"game/tf/addons/sourcemod/scripting/titan-seasonal/halloween.sp"
	),
	"utf8"
).replaceAll("\r\n", "\n");

/** A function of the file, from its signature to the closing brace. */
function body(signature: string): string {
	const start = HALLOWEEN.indexOf(signature);
	expect(start).toBeGreaterThan(-1);
	return HALLOWEEN.slice(start, HALLOWEEN.indexOf("\n}", start));
}

test("a robot is a skeleton from its model to its next spawn", () => {
	const spawn = body("public void Event_HolidaySpawn(");
	const cleared = spawn.indexOf("s_bSkeletonRobot[client] = false;");
	expect(cleared).toBeGreaterThan(-1);
	expect(cleared).toBeLessThan(spawn.indexOf("return;"));

	const model = body("void Halloween_SkeletonModel(");
	expect(model.indexOf("s_bSkeletonRobot[client] = true;")).toBeGreaterThan(
		model.indexOf('"SetCustomModel"')
	);
});

test("destroying one counts once, and a feigned death does not", () => {
	const death = body("public Action Event_HolidayDeath(");
	const counted = death.indexOf(
		"if (bot && s_bSkeletonRobot[client])\n\t{\n\t\ts_bSkeletonRobot[client] = false;\n\t\tSeasonal_Law(attacker, LAW_KILL_SKELETON);"
	);
	expect(counted).toBeGreaterThan(death.indexOf("death_flags"));
});
