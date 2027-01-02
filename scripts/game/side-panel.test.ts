// biome-ignore-all lint/performance/useTopLevelRegex: each pattern is used once
// The in-game side panel (titantf/titan#981, #889): a contract shows its
// objective in the website's words and a real bar, and every block ends in one
// blank line. Source pins: there is no SourcePawn VM in CI (the paging and
// Panel_Clip cases are in tests/test-titan-hud.sp).
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Glob } from "bun";

import { PLAYER_SETTING_DEFAULTS } from "../../packages/contracts/src/player-settings";

const DIR = join(import.meta.dir, "../../game/tf/addons/sourcemod/scripting");
const read = (path: string) => readFileSync(join(DIR, path), "utf8");
const panel = read("titan-contracts/panel.sp");
const format = read("titan-contracts/format.sp");
const missions = read("titan-missions/hud.sp");
const teamPanel = read("titan-missions/panel-pure.sp");
const challenges = read("titan-challenges/panel.sp");
const hud = read("titan-hud/panel.sp");
const pages = read("titan-hud/pages.sp");
const cache = read("titan-hud/cache.sp");
const quests = read("titan-quests/panel.sp");
const include = read("include/titan/hud.inc");
const server = readFileSync(
	join(
		import.meta.dir,
		"../../apps/server/src/services/game/challenges-contracts/contract-section.ts"
	),
	"utf8"
);

describe("side panel contract block (#981)", () => {
	test("the API sends each task's objective in the hub's words", () => {
		expect(server).toContain("taskObjectives(tasks, modules, kind)");
		expect(server).toContain('name: names[i] ?? ""');
	});

	test("shows the objective under the giver", () => {
		expect(panel).toContain("Format_Objective(client, n, out, maxlen, limit)");
		// An empty line above it; without an objective no gap at all.
		expect(panel).toContain('Format(out, maxlen, " \\n%s\\n", out)');
		expect(format).toContain("#define OBJECTIVE_MAX_BYTES");
	});

	test("draws a filled bar, not loose marks with 100%", () => {
		expect(format).toContain('#define BAR_FULL "■"');
		expect(format).toContain('#define BAR_EMPTY "□"');
		expect(format).not.toContain("100％");
		expect(format).not.toContain("CHAR_PROGRESS");
	});

	test("no stray separator line", () => {
		expect(panel).not.toContain("—");
	});
});

describe("side panel spacing (#889)", () => {
	test("every contract state ends in one blank line", () => {
		const formats = panel.match(/FormatEx\(text, maxlen, "[^"]*"/gu);
		// Ready, turning in, a pet egg's contract (#5430), and the others.
		expect(formats?.length).toBe(4);
		for (const f of formats ?? []) {
			expect(f.endsWith('\\n \\n"')).toBe(true);
		}
	});

	test("team contract and tracked quests end in a blank line", () => {
		expect(teamPanel).toContain('StrCat(out, maxlen, "\\n \\n");');
		expect(challenges.match(/\\n \\n", text/gu)?.length).toBe(2);
	});

	test("name, objective and progress stand apart (#1588)", () => {
		expect(panel).toContain('" \\n%s\\n", out)');
		expect(panel).toContain('"%s %s\\n%s\\n%s \\n%s\\n \\n"');
		expect(quests).toContain('"%s\\n \\n%s/%s\\n \\n"');
		// titan-hud ends a challenge at " \\n": the gap inside one is not that.
		expect(challenges).toContain('#define PANEL_GAP "  \\n"');
		expect(challenges.match(/\.\.\. PANEL_GAP \.\.\./gu)?.length).toBe(2);
	});

	test("a full panel is cut at a whole line", () => {
		expect(hud).toContain("Panel_Clip(text, PANEL_HINT_LEN)");
	});
});

describe("side panel pages (#1413)", () => {
	test("the player's two settings pick what is drawn", () => {
		expect(cache).toContain('TitanAPI_GetSetting(client, "panelMode", value)');
		expect(cache).toContain(
			'TitanAPI_GetSetting(client, "panelInterval", value)'
		);
		expect(hud).toContain(
			"Panel_Rotates(automatic, g_Cache[client].panelMode)"
		);
		expect(hud).toContain("g_Cache[client].panelInterval, text");
	});

	test("the paging knows the owner it treats in a special way", () => {
		expect(challenges).toContain('#define PANEL_OWNER "challenges"');
		expect(pages).toContain('StrEqual(owner, "challenges")');
	});
});

describe("one steady panel (#6868)", () => {
	const all = PLAYER_SETTING_DEFAULTS.panelMode;

	test("without a choice it does not rotate, in the plugin and in its list", () => {
		expect(pages).toContain(`#define PANEL_MODE_ALL    ${all}`);
		expect(read("titan-hud/globals.sp")).toContain(
			"empty.panelMode = PANEL_MODE_ALL;"
		);
		expect(read("include/titan/settings.inc")).toMatch(
			new RegExp(
				`"panelMode", "Side Panel Pages", \\d+, TitanSetting_Choice, TitanAccess_Everyone, ${all}, .*"sidePanel", 0 \\}`,
				"u"
			)
		);
	});

	test("Auto never rotates", () => {
		expect(read("titan-hud/page-turn.sp")).toContain(
			"return !automatic && mode == PANEL_MODE_ROTATE;"
		);
	});

	test("the Team Contract's name is part of its own block only", () => {
		expect(teamPanel).toContain(
			'#define TEAM_CONTRACT_HEADER "Team Contract\\n"'
		);
		expect(pages).not.toContain('"missions"');
	});

	test("the largest Team Contract fits in one block of the panel", () => {
		const number = (source: string, name: string) =>
			Number(source.match(new RegExp(`#define ${name} +(\\d+)`, "u"))?.[1]);
		expect(number(teamPanel, "TEAM_PANEL_ROOM")).toBe(
			number(pages, "PANEL_ROOM") - number(pages, "PANEL_MORE_ROOM")
		);
	});

	test("the reward is in the start message, not in the panel", () => {
		expect(teamPanel).not.toContain("Reward");
		expect(read("titan-missions/panel.sp")).not.toContain("Reward");
		expect(missions).toContain("Contract_RewardText(CONTRACT_GOAL, reward");
		expect(
			read("titan-missions/sidequest-hud.sp").match(/Reward: %s\./gu)?.length
		).toBe(2);
	});

	test('every text a player reads says "Team Contract"', () => {
		// The server log, command help and the kick of a helper bot are not read in game.
		const skipped =
			/LogMessage|LogAction|LogError|RegAdminCmd|CreateConVar|KickClient|^\s*(?:\/\/|\/?\*)/u;
		const old = /"[^"]*(?:Team Contracts|[Tt]eam contract)[^"]*"/u;
		const found = [...new Glob("**/*.{sp,inc}").scanSync(DIR)]
			.filter((file) => !file.startsWith("tests"))
			.flatMap((file) =>
				read(file)
					.split("\n")
					.filter((line) => old.test(line) && !skipped.test(line))
					.map((line) => `${file}: ${line.trim()}`)
			);
		expect(found).toEqual([]);
	});
});

describe("only what can progress on this map (#1419)", () => {
	test("contracts, challenges and quests", () => {
		expect(panel).toContain("rank < 0 || !Panel_FitsMap(client, n)");
		expect(challenges).toContain("!= -1 && slot.local && Panel_Block(");
		expect(quests).toContain("s_bLocal[index] && StrEqual(");
		expect(quests).toContain("|| !s_bLocal[index] || g_Quest");
	});

	test("the panel has no line for what is elsewhere", () => {
		for (const owner of [panel, challenges, quests]) {
			expect(owner).not.toContain("Not on this map");
			expect(owner).not.toContain("Not here");
		}
	});

	test("the Track message says when it shows on other maps", () => {
		expect(read("include/titan/tracking.inc")).toContain(
			"It shows on maps where it can progress."
		);
		for (const file of [
			"titan-challenges/menus.sp",
			"titan-contracts/contracker.sp",
			"titan-quests/actions.sp",
		]) {
			expect(read(file)).toContain("TitanTracking_Hint(client, ");
		}
	});
});

describe("only what the player tracks, on Auto and on Manual (#1419)", () => {
	const offers = (source: string) =>
		source.match(/(?:TitanHud_OfferPanelLine|Panel_OfferSlot)\(client,.*/gu);

	test("a contract needs its place in the tracked list", () => {
		// -1 also while that list is not known yet.
		expect(panel).toContain(
			'TitanTracking_Rank(client, "contract", g_Contract[client][n].runId, -1)'
		);
		expect(panel).toMatch(
			/if \(rank < 0 \|\| [^\n]*\)\s*\{\s*continue;\s*\}\s*if \(automatic\)/u
		);
	});

	test("a quest that is not tracked is skipped", () => {
		expect(quests).toContain("if (ranks[slot] < 0 || ");
		expect(offers(quests)?.length).toBe(1);
	});

	test("only tracked challenges are offered", () => {
		expect(challenges).toContain("Panel_OfferSlot(client, slot, i);");
		expect(offers(challenges)?.length).toBe(2);
		expect(challenges).not.toContain("PICKS");
	});

	test("old pins never stand in for the tracked list", () => {
		for (const owner of [panel, challenges, quests]) {
			expect(owner).not.toContain(".pinned");
		}
	});

	test("the Team Contract is never added by Auto", () => {
		expect(missions).toContain('(client, "team", "team", -1) : -1;');
		expect(missions).not.toContain("TitanHud_IsPanelAuto");
	});

	test("titan-hud drops an offer that is not tracked", () => {
		expect(read("titan-hud/auto.sp")).toContain(
			"AUTO_TIER_PROGRESS && (item.order < 0 || !item.here)"
		);
	});
});

describe("side panel Auto mode (#1419)", () => {
	test("works next to a titan-hud built before Auto", () => {
		for (const owner of [panel, challenges, quests]) {
			expect(owner).toContain(
				'GetFeatureStatus(FeatureType_Native, "TitanHud_IsPanelAuto")'
			);
		}
		for (const native of ["IsPanelAuto", "OfferPanelLine"]) {
			expect(include).toContain(`MarkNativeAsOptional("TitanHud_${native}")`);
		}
	});

	test("offered blocks end in one blank line", () => {
		expect(panel).toContain(
			'FormatEx(block, sizeof(block), "%s %s\\n%s\\n%s \\n%s\\n \\n"'
		);
		expect(quests).toContain('"%s\\n \\n%s/%s\\n \\n"');
	});
});
