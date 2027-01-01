// Tests of titan-mvm/quiet.sp (#1453) inside TF2: the setting of the bullet streaks exists, is sent to players, and gets
// its own value back.
#pragma semicolon 1
#pragma newdecls required

#include <sourcemod>

#include "harness.sp"
#include "../titan-mvm/quiet.sp"

public Plugin myinfo =
{
	name = "Titan tests: titan-mvm quiet maps",
	author = "Titan",
	description = "SourceMod tests of titan-mvm/quiet.sp",
	version = "1.0.0",
	url = "https://titan.tf"
};

static ConVar s_cvTracers;
static ConVar s_cvLast;

public void OnPluginStart()
{
	s_cvLast = CreateConVar("titan_mvm_last", "1");
	Tests_Begin("titan-mvm-quiet");
	Tests_Run("which maps", Test_Maps);
	Tests_Run("TF2 has the setting and sends it to players", Test_Setting);
	Tests_Run("on and off again", Test_OnOff);
	Tests_Run("on twice keeps the first value", Test_Twice);
	Tests_Run("a value changed meanwhile stays", Test_Changed);
	Tests_Run("off without on changes nothing", Test_OnlyOff);
	Tests_End();
}

void Test_Maps()
{
	AssertTrue("episode 7", Quiet_Is("mvm_ma_ep7_3_v3"));
	AssertTrue("another version, capitals", Quiet_Is("MVM_MA_EP7_3_V4"));
	AssertFalse("episode 8", Quiet_Is("mvm_ma_ep8_3_v4"));
	AssertFalse("a stock map", Quiet_Is("mvm_decoy"));
	AssertFalse("no map", Quiet_Is(""));
}

void Test_Setting()
{
	s_cvTracers = FindConVar("tf_useparticletracers");
	AssertTrue("it is there", s_cvTracers != null);
	AssertTrue("sent to players", (s_cvTracers.Flags & FCVAR_REPLICATED) != 0);
	AssertTrue("on by default", s_cvTracers.BoolValue);
}

void Test_OnOff()
{
	s_cvLast.SetString("1");
	Quiet_On();
	AssertEq("streaks", s_cvTracers.IntValue, 0);
	AssertEq("outlines", s_cvLast.IntValue, 0);
	Quiet_Off();
	AssertEq("streaks back", s_cvTracers.IntValue, 1);
	AssertEq("outlines back", s_cvLast.IntValue, 1);
}

void Test_Twice()
{
	Quiet_On();
	Quiet_On();
	Quiet_Off();
	AssertEq("streaks back", s_cvTracers.IntValue, 1);
}

void Test_Changed()
{
	s_cvLast.SetString("1");
	Quiet_On();
	s_cvLast.SetString("2");
	Quiet_Off();
	AssertEq("staff's value", s_cvLast.IntValue, 2);
	s_cvLast.SetString("0");
	Quiet_On();
	Quiet_Off();
	AssertEq("off on this server stays off", s_cvLast.IntValue, 0);
}

void Test_OnlyOff()
{
	Quiet_Off();
	AssertEq("streaks", s_cvTracers.IntValue, 1);
}
