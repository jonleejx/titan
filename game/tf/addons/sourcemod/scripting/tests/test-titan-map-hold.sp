// Tests of the hold on a map (#1453) inside TF2: titan-mapfetch/held.sp refuses the map, one file on the server lifts
// that at once, and without the file the map is refused again. No release, restart or map change in between.
#pragma semicolon 1
#pragma newdecls required

#include <sourcemod>
#include <titan/common/map-trial>
#include <titan/common/tag>

#include "harness.sp"

#define MAP_LEN 64

// What held.sp takes from the rest of titan-mapfetch.
bool g_bLeaving, g_bHeld;
char g_sNext[MAP_LEN], g_sCurrent[MAP_LEN];

#include "../../../../../server/plugins/titan-mapfetch/held.sp"

public Plugin myinfo =
{
	name = "Titan tests: a map on hold",
	author = "Titan",
	description = "SourceMod tests of titan-mapfetch/held.sp",
	version = "1.0.0",
	url = "https://titan.tf"
};

bool MapHasFile(const char[] map)
{
	char found[PLATFORM_MAX_PATH];
	return FindMap(map, found, sizeof(found)) == FindMap_Found;
}

bool SameMap(const char[] a, const char[] b)
{
	return StrEqual(a, b, false);
}

bool NextInCycle(const char[] map, char[] next, int maxlen)
{
	strcopy(next, maxlen, map);
	return false;
}

bool GameOver()
{
	return false;
}

void ReleaseChange()
{
}

void Who(int client, char[] by, int maxlen)
{
	FormatEx(by, maxlen, "%d", client);
}

public void OnPluginStart()
{
	Tests_Begin("titan-map-hold");
	Tests_Run("refused without the file", Test_Held);
	Tests_Run("the file lifts one map", Test_Trial);
	Tests_Run("refused again without the file", Test_Back);
	Tests_Run("lifted again, and refused after a group crash", Test_Group);
	Tests_Run("unused parts stay quiet", Test_Quiet);
	Tests_End();
}

void TrialFile(char[] path, int maxlen)
{
	BuildPath(Path_SM, path, maxlen, TITAN_MAP_TRIAL_PATH);
}

void Lift(const char[] map)
{
	char path[PLATFORM_MAX_PATH];
	TrialFile(path, sizeof(path));
	File file = OpenFile(path, "w");
	file.WriteLine("%s", map);
	delete file;
}

void Test_Held()
{
	AssertTrue("episode 7", HeldAt("mvm_ma_ep7_3_v3") != -1);
	AssertTrue("a Workshop map", HeldAt("workshop_2940990507") != -1);
	AssertEq("episode 8", HeldAt("mvm_ma_ep8_3_v4"), -1);
}

void Test_Trial()
{
	Lift("mvm_ma_ep7_3_v3");
	AssertEq("episode 7", HeldAt("mvm_ma_ep7_3_v3"), -1);
	AssertEq("as a vote list shows it", HeldAt("mvm_ma_ep7_3_v3 (Machine Attacks)"), -1);
	AssertTrue("the other maps stay on hold", HeldAt("workshop_2940990507") != -1);
}

void Test_Back()
{
	char path[PLATFORM_MAX_PATH];
	TrialFile(path, sizeof(path));
	AssertTrue("the file is deleted", DeleteFile(path));
	AssertTrue("episode 7", HeldAt("mvm_ma_ep7_3_v3") != -1);
}

void Test_Group()
{
	Lift("mvm_ma_ep7_3_v3");
	AssertEq("lifted", HeldAt("mvm_ma_ep7_3_v3"), -1);
	AssertTrue("the trial ends", Titan_EndMapTrial());
	AssertTrue("episode 7", HeldAt("mvm_ma_ep7_3_v3") != -1);
}

void Test_Quiet()
{
	g_bLeaving = g_bHeld = false;
	AssertEq("no map", HeldAt(""), -1);
	AssertFalse("nothing is asked for", g_bLeaving || g_bHeld || g_sNext[0] != '\0' || g_sCurrent[0] != '\0');
}
