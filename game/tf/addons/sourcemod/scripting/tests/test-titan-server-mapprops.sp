// Tests of titan-server/mapprops-pure.sp (#3709): which props of a map go, and which get another model.
#pragma semicolon 1
#pragma newdecls required

#include <sourcemod>

#include "harness.sp"
#include "../titan-server/mapprops-pure.sp"

public Plugin myinfo =
{
	name = "Titan tests: titan-server map props",
	author = "Titan",
	description = "SourceMod tests of titan-server/mapprops-pure.sp",
	version = "1.0.0",
	url = "https://titan.tf"
};

public void OnPluginStart()
{
	Tests_Begin("titan-server-mapprops");
	Tests_Run("MapProps_Find takes a prop out or gives it a model", Test_Find);
	Tests_Run("MapProps_Find leaves other props and maps", Test_Other);
	Tests_Run("MapProps_NeedsPink", Test_Pink);
	Tests_End();
}

void Test_Find()
{
	char model[PLATFORM_MAX_PATH] = "x";
	AssertTrue("listed map", MapProps_Listed("slender_midas_v5"));
	AssertTrue("goes", MapProps_Find("slender_midas_v5", "1005147", model, sizeof(model)));
	AssertTrue("no model", model[0] == '\0');
	AssertTrue("stays", MapProps_Find("slender_fright_yard_b1f", "793919", model, sizeof(model)));
	AssertTrue("the packed pumpkin", StrEqual(model, "models/props_well_event/pumpkin_01.mdl"));
}

void Test_Other()
{
	char model[PLATFORM_MAX_PATH];
	AssertFalse("another prop", MapProps_Find("slender_midas_v5", "793919", model, sizeof(model)));
	AssertFalse("another map", MapProps_Find("slender_forest", "1005147", model, sizeof(model)));
	AssertFalse("not listed", MapProps_Listed("slender_forest"));
}

void Test_Pink()
{
	AssertTrue("turbine", MapProps_NeedsPink("slender_turbine_lz_b6b_fix1"));
	AssertFalse("midas", MapProps_NeedsPink("slender_midas_v5"));
}
