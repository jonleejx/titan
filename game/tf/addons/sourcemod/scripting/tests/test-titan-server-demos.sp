// Tests of titan-server/demos-pure.sp (#259): when a recording ends, and the name of its file.
#pragma semicolon 1
#pragma newdecls required

#include <sourcemod>

#include "harness.sp"
#include "../titan-server/demos-pure.sp"

public Plugin myinfo =
{
	name = "Titan tests: titan-server demos",
	author = "Titan",
	description = "SourceMod tests of titan-server/demos-pure.sp",
	version = "1.0.0",
	url = "https://titan.tf"
};

public void OnPluginStart()
{
	Tests_Begin("titan-server-demos");
	Tests_Run("Demos_IsOver empty, round end, too long", Test_DemosOver);
	Tests_Run("Demos_UploaderRuns never, old, fresh", Test_DemosUploader);
	Tests_Run("Demos_FileName only allowed characters", Test_DemosName);
	Tests_End();
}

void Test_DemosOver()
{
	AssertTrue("just started", !Demos_IsOver(0, 0, false));
	AssertTrue("a player gone for a moment", !Demos_IsOver(100, 59, false));
	AssertTrue("nobody for a minute", Demos_IsOver(100, 60, false));
	AssertTrue("a round end in the first hour", !Demos_IsOver(3599, 0, true));
	AssertTrue("a round end after an hour", Demos_IsOver(3600, 0, true));
	AssertTrue("no round end: goes on", !Demos_IsOver(10799, 0, false));
	AssertTrue("no round end for 3 h", Demos_IsOver(10800, 0, false));
}

void Test_DemosUploader()
{
	AssertTrue("no file", !Demos_UploaderRuns(-1, 1798761600));
	AssertTrue("a minute ago", Demos_UploaderRuns(1798761600 - 60, 1798761600));
	AssertTrue("15 min ago", !Demos_UploaderRuns(1798761600 - 900, 1798761600));
}

void Test_DemosName()
{
	char name[120];
	Demos_FileName(1798761600 + 43205, "Turbine x1000", "mvm_Decoy", name, sizeof(name));
	AssertTrue("start, server and map", StrEqual(name, "20270101-120005_turbine-x1000_mvm_decoy"));
	Demos_FileName(1798761600, "", "../a.b\";quit", name, sizeof(name));
	AssertTrue("nothing that leaves the folder or the command", StrEqual(name, "20270101-000000_none_a-b-quit"));
	Demos_FileName(1798761600, "a_b ★ c__", "workshop/koth_x.ugc123", name, sizeof(name));
	AssertTrue("no \"_\" in the server part", StrEqual(name, "20270101-000000_a-b-c_workshop-koth_x-ugc123"));
	char longText[200];
	for (int i = 0; i < sizeof(longText) - 1; i++)
	{
		longText[i] = 'x';
	}
	Demos_FileName(1798761600, longText, longText, name, sizeof(name));
	AssertTrue("120 with .dem.gz", strlen(name) + 7 <= 120 && strlen(name) == 16 + 2 * DEMOS_PART_LEN + 1);
}
