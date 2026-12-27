// A mode, modifier or perk that changes while an MvM run counts (titantf/titan#3255
// to #3260). Source pins. The pure rules are in tests/test-titan-mvm-perks.sp, and
// `game/tests/mvm-midwave.sh <out> modes` plays the runs. `bun run game:test`.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const TITAN_MVM = join(
	import.meta.dir,
	"../../game/tf/addons/sourcemod/scripting/titan-mvm"
);
const read = (file: string) =>
	readFileSync(join(TITAN_MVM, file), "utf8").replaceAll("\r\n", "\n");

/** The body of the function whose head starts with `head`, up to its closing brace. */
function body(file: string, head: string) {
	const source = read(file);
	const start = source.indexOf(`\n${head}`);
	expect(start, `${head} in ${file}`).toBeGreaterThanOrEqual(0);
	return source.slice(start, source.indexOf("\n}\n", start));
}

describe("records and rating (#3255)", () => {
	test("Fast mode counts until its extra cash is gone, everywhere the same", () => {
		expect(body("fast.sp", "bool Fast_Counts()")).toContain("g_bFastGiven");
		expect(body("fast.sp", "public any Native_FastMission(")).toContain(
			"return Fast_Counts();"
		);
		expect(body("times.sp", "void Times_CheckSettings()")).toContain(
			"Fast_Counts()"
		);
		expect(read("rating-load.sp")).not.toContain("Fast_On()");
	});
});

describe("Chaos", () => {
	test("the same mission from the start ends the effects, a wave jump does not (#3256)", () => {
		expect(body("chaos.sp", "void Chaos_Init()")).toContain(
			"ChaosMission_Init();"
		);
		expect(body("chaos-mission.sp", "public void Event_ChaosReset(")).toContain(
			"if (g_bChaosOn && !CashCarry_Jumping())"
		);
		expect(body("chaos.sp", "public Action Timer_Chaos(")).toContain(
			"if (ChaosMission_NewRun("
		);
		expect(body("chaos-mission.sp", "bool ChaosMission_NewRun(")).toContain(
			"g_bChaosRestarted || !StrEqual(popfile, last, false)"
		);
	});

	test("Low Gravity leaves who is lower already (#3260)", () => {
		expect(
			body("chaos-effects.sp", "static void ChaosFx_TickDefender(")
		).toContain("gravity <= 0.0 || gravity > CHAOS_RED_GRAVITY_SCALE");
	});
});

describe("votes", () => {
	test("a Fast mode vote that ends in a wave changes nothing (#3257)", () => {
		const result = body("fast.sp", "static void Fast_Result(");
		const check = result.indexOf("if (!Mission_BetweenWaves())");
		expect(check).toBeGreaterThan(0);
		expect(check).toBeLessThan(result.indexOf("g_cvFast.SetBool("));
	});

	test("only defenders vote on a mode, and AFK ones do not count (#3259)", () => {
		expect(body("vote.sp", "bool Vote_IsDefender(")).toContain("TFTeam_Red");
		const places: [file: string, head: string][] = [
			["chaos.sp", "public Action Command_Chaos("],
			["chaos.sp", "static int Chaos_Voters("],
			["fast.sp", "public Action Command_FastMode("],
			["mods-menu.sp", "static void Mods_Refusal("],
			["mods-menu.sp", "static bool Mods_StartVote("],
		];
		for (const [file, head] of places) {
			expect(body(file, head)).toContain("Vote_IsDefender(");
		}
		for (const file of ["chaos.sp", "fast.sp", "mods-menu.sp"]) {
			expect(read(file)).toContain("Vote_Active(afk, true)");
			expect(read(file)).not.toContain("Vote_Active(afk)");
		}
	});
});

test("a perk that does nothing in this run is not given or picked (#3258)", () => {
	const close = body("perks-menu.sp", "void PerksMenu_Close()");
	expect(close.match(/Perks_DefaultSlot\(/gu)).toHaveLength(2);
	expect(body("perks-menu.sp", "static void PerksMenu_Choose(")).toContain(
		"Perks_IsWasted("
	);
	for (const head of [
		"public int PerksMenu_OnPick(",
		"public Action Command_Perk(",
	]) {
		expect(body("perks-menu.sp", head)).toContain("PerksMenu_Choose(");
	}
});
