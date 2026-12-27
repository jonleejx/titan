// Tests of titan-consumables/modeclass_pure.sp (#3740) and rearm.sp (#3742): which modes refuse Change Class, and a player
// without weapons gets them back. Randomizer itself is not here: plain TF2 gives the weapons at the respawn.
#pragma semicolon 1
#pragma newdecls required

#include <sourcemod>
#include <sdktools>
#include <tf2>
#include <tf2_stocks>

#include "harness.sp"
#include "../titan-consumables/modeclass_pure.sp"
#include "../titan-consumables/rearm.sp"

public Plugin myinfo =
{
	name = "Titan tests: consumables by game mode",
	author = "Titan",
	description = "SourceMod tests of titan-consumables/modeclass_pure.sp and rearm.sp",
	version = "1.0.0",
	url = "https://titan.tf"
};

public void OnPluginStart()
{
	Tests_Begin("titan-consumables-modes");
	Tests_Run("The mode titan-modes found", Test_Id);
	Tests_Run("Without titan-modes", Test_NoId);
	Tests_Run("A player without weapons", Test_Rearm);
	Tests_End();
}

public void Test_Id()
{
	AssertTrue("Gun Game picks the class", ModeClass_Picks("gungame", "", "koth_viaduct"));
	AssertTrue("Randomizer picks the class", ModeClass_Picks("randomizer", "", "koth_viaduct"));
	AssertTrue("Class Wars picks the class", ModeClass_Picks("class-wars", "", "arena_well"));
	AssertTrue("TF2Ware picks the class", ModeClass_Picks("tf2ware", "", "tf2ware_ultimate"));
	AssertFalse("MvM does not", ModeClass_Picks("mvm", "", "mvm_decoy"));
	AssertFalse("the mode counts, not an old server type", ModeClass_Picks("mvm", "Randomizer", "mvm_decoy"));
}

public void Test_NoId()
{
	AssertTrue("server type Gun Game", ModeClass_Picks("", "Gun Game", "koth_viaduct"));
	AssertTrue("server type Randomizer", ModeClass_Picks("", "Randomizer", "koth_viaduct"));
	AssertTrue("server type Class Wars", ModeClass_Picks("", "Class Wars", "arena_well"));
	AssertTrue("a gg_ map", ModeClass_Picks("", "", "gg_harvest"));
	AssertTrue("a tf2ware_ map", ModeClass_Picks("", "", "tf2ware_ultimate"));
	AssertFalse("a normal server", ModeClass_Picks("", "", "koth_viaduct"));
	AssertFalse("gg_ inside a name", ModeClass_Picks("", "", "koth_egg_final"));
	AssertFalse("an x1000 server", ModeClass_Picks("", "x1000", "koth_viaduct"));
}

public void Test_Rearm()
{
	int client = CreateFakeClient("Rearm");
	AssertTrue("a bot joins", client > 0);
	ChangeClientTeam(client, 2);
	SetEntProp(client, Prop_Send, "m_iDesiredPlayerClass", view_as<int>(TFClass_Soldier));
	TF2_RespawnPlayer(client);
	bool alive = IsPlayerAlive(client), atSpawn = Rearm_Unarmed(client);
	TF2_RemoveAllWeapons(client);
	bool stripped = Rearm_Unarmed(client);
	Rearm_Respawn(client);
	bool after = Rearm_Unarmed(client), lives = IsPlayerAlive(client);
	KickClient(client);
	AssertTrue("the bot is alive", alive);
	AssertFalse("it has weapons", atSpawn);
	AssertTrue("without weapons it is found", stripped);
	AssertTrue("it lives on", lives);
	AssertFalse("and has weapons again", after);
}
