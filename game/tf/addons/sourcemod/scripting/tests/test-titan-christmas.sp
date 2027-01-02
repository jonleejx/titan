// Tests of the Christmas season (include/titan/common/christmas.inc, titantf/titan#6997): the clock
// walks over both ends of it in two winters, and the maps that leave the rotation with it.
// Run by `bun run game:test:sm`.
#pragma semicolon 1
#pragma newdecls required

#include <sourcemod>

#include "harness.sp"
#include <titan/common/christmas>

public Plugin myinfo =
{
	name = "Titan tests: Christmas season",
	author = "Titan",
	description = "SourceMod tests of include/titan/common/christmas.inc",
	version = "1.0.0",
	url = "https://titan.tf"
};

// Written out, not worked out by the code under test: 1 December 00:00:00 and 2 January 16:00:00 UTC.
#define START_2026 1796083200
#define END_2027 1798905600
#define START_2027 1827619200
#define END_2028 1830441600

public void OnPluginStart()
{
	Tests_Begin("titan-christmas");
	Tests_Run("the start, 30 November to 1 December", Test_Start);
	Tests_Run("the end, 2 January 15:59:59 to 16:00:00", Test_End);
	Tests_Run("every hour of two years", Test_Hours);
	Tests_Run("the season that runs or comes next", Test_Window);
	Tests_Run("the line in the log", Test_Text);
	Tests_Run("Christmas maps", Test_Maps);
	Tests_End();
}

void Test_Start()
{
	AssertFalse("30 November 2026 00:00:00", Titan_ChristmasAt(START_2026 - 86400));
	AssertFalse("30 November 2026 23:59:59", Titan_ChristmasAt(START_2026 - 1));
	AssertTrue("1 December 2026 00:00:00", Titan_ChristmasAt(START_2026));
	AssertFalse("30 November 2027 23:59:59", Titan_ChristmasAt(START_2027 - 1));
	AssertTrue("1 December 2027 00:00:00", Titan_ChristmasAt(START_2027));
}

void Test_End()
{
	AssertTrue("2 January 2027 00:00:00", Titan_ChristmasAt(END_2027 - 16 * 3600));
	AssertTrue("2 January 2027 15:59:59", Titan_ChristmasAt(END_2027 - 1));
	AssertFalse("2 January 2027 16:00:00", Titan_ChristmasAt(END_2027));
	AssertTrue("2 January 2028 15:59:59", Titan_ChristmasAt(END_2028 - 1));
	AssertFalse("2 January 2028 16:00:00", Titan_ChristmasAt(END_2028));
}

void Test_Hours()
{
	int wrong;
	for (int now = START_2026 - 30 * 86400; now < END_2028 + 30 * 86400; now += 3600)
	{
		bool on = (now >= START_2026 && now < END_2027) || (now >= START_2027 && now < END_2028);
		wrong += Titan_ChristmasAt(now) == on ? 0 : 1;
	}
	AssertEq("hours that are wrong", wrong, 0);
}

void Test_Window()
{
	int from, until;
	Titan_ChristmasWindow(START_2026 - 1, from, until);
	AssertEq("before it: its start", from, START_2026);
	AssertEq("before it: its end", until, END_2027);
	Titan_ChristmasWindow(END_2027 - 1, from, until);
	AssertEq("the last second: its start", from, START_2026);
	AssertEq("the last second: its end", until, END_2027);
	Titan_ChristmasWindow(END_2027, from, until);
	AssertEq("over: the next start", from, START_2027);
	AssertEq("over: the next end", until, END_2028);
}

void Test_Text()
{
	char text[128];
	Titan_ChristmasText(END_2027 - 1, text, sizeof(text));
	AssertStrEq("on", text, "on, until 2 January 2027 16:00 UTC");
	Titan_ChristmasText(END_2027, text, sizeof(text));
	AssertStrEq("off", text, "off, next 1 December 2027 00:00 UTC to 2 January 2028 16:00 UTC");
}

void Test_Maps()
{
	static const char christmas[][] =
	{
		"trade_psykopat2_xmas", "xmas_party_b5", "jump_christmas", "vsh_oilrig_holiday", "koth_krampus", "pl_chilly",
		"plr_matterhorn", "pl_wutville_event", "CP_Outpost", "workshop/cp_gorge_xmas.ugc557778005", "workshop/pl_polar.ugc2628069759"
	};
	// Snow alone is not Christmas, and neither is another event.
	static const char others[][] =
	{
		"ctf_2fort", "mvm_coldwater", "mvm_winter_b5", "mvm_snowfall_rc2", "koth_snowtower", "cp_gravelpit_snowy",
		"ctf_doublecross", "ctf_turbine", "koth_harvest_event", "trade_psykopat2_fix", "workshop_3238254048"
	};
	AssertFalse("no name", Titan_IsChristmasMap(""));
	for (int i = 0; i < sizeof(christmas); i++)
	{
		AssertTrue(christmas[i], Titan_IsChristmasMap(christmas[i]));
	}
	for (int i = 0; i < sizeof(others); i++)
	{
		AssertFalse(others[i], Titan_IsChristmasMap(others[i]));
	}
}
