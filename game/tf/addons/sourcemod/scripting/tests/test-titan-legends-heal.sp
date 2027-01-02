// titan-legends/heal-block.sp (#1208, #6931): no heal reaches a legend, and the question if the detour still works, with
// a bot and TF2's own code. Run by hand: .github/workflows/plugin-tests.yml.
#pragma semicolon 1
#pragma newdecls required

#include <sourcemod>
#include <sdktools>
#include <dhooks>
#include <tf2>
#include <tf2_stocks>
#undef REQUIRE_PLUGIN
#include <tf2attributes>
#define REQUIRE_PLUGIN
#include "harness.sp"
#include "../titan-legends/heal-block.sp"

static int s_iBot;
static bool s_bLegend;
static int s_iAnswers;

public Plugin myinfo =
{
	name = "test-titan-legends-heal",
	author = "Titan",
	description = "Tests for the heal block of the legends",
	version = "1.0",
	url = "https://titan.tf"
};

/* What heal-block.sp takes from the rest of the plugin. */
bool HealBlock_Answer(int client, float amount)
{
	s_iAnswers++;
	return client == s_iBot && s_bLegend && amount > 0.0;
}

public APLRes AskPluginLoad2(Handle myself, bool late, char[] error, int errMax)
{
	MarkNativeAsOptional("TF2Attrib_SetByName");
	MarkNativeAsOptional("TF2Attrib_GetByName");
	MarkNativeAsOptional("TF2Attrib_GetValue");
	return APLRes_Success;
}

public void OnPluginStart()
{
	Tests_Begin("titan-legends-heal");
	s_iBot = CreateFakeClient("Legend");
	ChangeClientTeam(s_iBot, 2);
	SetEntProp(s_iBot, Prop_Send, "m_iDesiredPlayerClass", view_as<int>(TFClass_Soldier));
	TF2_RespawnPlayer(s_iBot);
	Tests_Run("before the detour", Test_Before);
	Tests_Run("the question reaches it", Test_Works);
	Tests_Run("a heal of TF2", Test_Heal);
	Tests_Run("the detour is gone", Test_Gone);
	KickClient(s_iBot);
	Tests_End();
}

/** TF2 heals the bot, at 50 health, by 40. Its health after it. */
static int Healed()
{
	SetEntityHealth(s_iBot, 50);
	SDKCall(g_hHealBlockAsk, s_iBot, 40.0, 0);
	return GetClientHealth(s_iBot);
}

public void Test_Before()
{
	AssertTrue("the bot is alive", IsPlayerAlive(s_iBot));
	AssertFalse("not there yet", HealBlock_Works(s_iBot));
	AssertTrue("it starts", HealBlock_Init());
}

public void Test_Works()
{
	SetEntityHealth(s_iBot, 50);
	s_bLegend = false;
	AssertTrue("a player", HealBlock_Works(s_iBot));
	s_bLegend = true;
	AssertTrue("a legend", HealBlock_Works(s_iBot));
	AssertEq("the health is the same", GetClientHealth(s_iBot), 50);
	AssertEq("the plugin is not asked", s_iAnswers, 0);
}

public void Test_Heal()
{
	s_bLegend = false;
	AssertEq("a player gets it", Healed(), 90);
	s_bLegend = true;
	AssertEq("a legend gets nothing", Healed(), 50);
	AssertEq("the plugin was asked for each", s_iAnswers, 2);
}

/** As after the sigsegv extension switched it off: nothing calls us. */
public void Test_Gone()
{
	AssertTrue("switched off", g_hHealBlock.Disable(Hook_Pre, HealBlock_OnTakeHealth));
	AssertFalse("the question says so", HealBlock_Works(s_iBot));
	AssertEq("a heal arrives", Healed(), 90);
	AssertTrue("switched on", g_hHealBlock.Enable(Hook_Pre, HealBlock_OnTakeHealth));
	AssertTrue("the question says so too", HealBlock_Works(s_iBot));
	if (LibraryExists("tf2attributes"))
	{
		HealBlock_SetAttributes(s_iBot);
		AssertEq("TF2's own block", HealBlock_CountAttributes(s_iBot), HEAL_BLOCK_ATTRIBUTES);
	}
}
