// Tests of titan/common/map-trial.inc (#1453) with the real file on a server: one file lifts the hold of a map, and
// without it the hold is back at once.
#pragma semicolon 1
#pragma newdecls required

#include <sourcemod>
#include <titan/common/map-trial>

#include "harness.sp"

public Plugin myinfo =
{
	name = "Titan tests: a map on trial",
	author = "Titan",
	description = "SourceMod tests of titan/common/map-trial.inc",
	version = "1.0.0",
	url = "https://titan.tf"
};

public void OnPluginStart()
{
	Tests_Begin("titan-map-trial");
	Tests_Run("no file, no trial", Test_None);
	Tests_Run("a map in the file, and its missions", Test_On);
	Tests_Run("the end of a trial", Test_End);
	Tests_Run("a second trial, and its end", Test_Again);
	Tests_End();
}

void Trial(const char[] text)
{
	char path[PLATFORM_MAX_PATH];
	BuildPath(Path_SM, path, sizeof(path), TITAN_MAP_TRIAL_PATH);
	File file = OpenFile(path, "w");
	file.WriteLine("%s", text);
	delete file;
}

void Test_None()
{
	AssertFalse("on trial", Titan_OnMapTrial("mvm_ma_ep7_3_v3"));
	AssertFalse("nothing to end", Titan_EndMapTrial());
}

void Test_On()
{
	Trial("mvm_ma_ep7_3_v3 // #1453");
	AssertTrue("the map", Titan_OnMapTrial("mvm_ma_ep7_3_v3"));
	AssertTrue("its mission", Titan_OnMapTrial("mvm_ma_ep7_3_v3_int_default"));
	AssertFalse("another version", Titan_OnMapTrial("mvm_ma_ep7_3_v31"));
	AssertFalse("another map", Titan_OnMapTrial("mvm_ma_ep8_3_v4"));
}

void Test_End()
{
	AssertTrue("ended", Titan_EndMapTrial());
	AssertFalse("on hold at once", Titan_OnMapTrial("mvm_ma_ep7_3_v3"));
	AssertFalse("only once", Titan_EndMapTrial());
}

void Test_Again()
{
	Trial("mvm_ma_ep7_3_v3");
	AssertTrue("on trial", Titan_OnMapTrial("mvm_ma_ep7_3_v3"));
	AssertTrue("ended, over the file of the first one", Titan_EndMapTrial());
	AssertFalse("on hold", Titan_OnMapTrial("mvm_ma_ep7_3_v3"));
}
