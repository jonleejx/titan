// Who a wave and a mission are recorded for (#3538): the humans on RED, and those on BLU when Attack on
// Teufort has all humans there. Source pins: AOT is not on the test server. `bun run game:test`.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const SCRIPTING = join(
	import.meta.dir,
	"..",
	"..",
	"game/tf/addons/sourcemod/scripting"
);
const read = (rel: string) =>
	readFileSync(join(SCRIPTING, rel), "utf8").replaceAll("\r\n", "\n");
const body = (source: string, head: string) => {
	const start = source.indexOf(`${head}\n{`);
	expect(start).toBeGreaterThan(-1);
	return source.slice(start, source.indexOf("\n}", start));
};

describe("the humans who fight a wave", () => {
	const globals = read("titan-mvm/globals.sp");
	const novus = read("titan-mvm/novus.sp");

	test("are on RED, or on BLU when Attack on Teufort says so", () => {
		const team = body(globals, "int Mvm_HumanTeam()");
		expect(team).toContain("AOT_GetHumanTeam() == view_as<int>(TFTeam_Blue)");
		expect(team.trimEnd()).toEndWith("return view_as<int>(TFTeam_Red);");
	});

	test("a server without Attack on Teufort loads the plugin", () => {
		expect(globals).toContain('MarkNativeAsOptional("AOT_GetHumanTeam");');
		expect(body(globals, "int Mvm_HumanTeam()")).toContain(
			'GetFeatureStatus(FeatureType_Native, "AOT_GetHumanTeam") == FeatureStatus_Available\n\t\t&&'
		);
		expect(read("titan-mvm.sp")).toContain("\tMvm_MarkOptional();");
	});

	test("are in the records, with their class and their AFK seconds", () => {
		expect(body(novus, "bool Novus_Participant(int client)")).toContain(
			"Mvm_IsDefender(client)"
		);
		expect(body(novus, "void Novus_AddClass(int client)")).toContain(
			"if (Mvm_IsDefender(client))"
		);
		expect(
			body(
				read("titan-mvm/wave-afk.sp"),
				"public Action Timer_WaveAfk(Handle timer)"
			)
		).toContain("if (Mvm_IsDefender(client))");
	});

	test("their kills and damage count on the robots of the other team", () => {
		expect(body(novus, "bool Novus_IsRobot(int client)")).toContain(
			"GetClientTeam(client) == Mvm_RobotTeam()"
		);
	});
});
