// Tests of titan-consumables by game mode: modeclass_pure.sp (#3740, #3815, #3847), bossmode_pure.sp (#3806),
// bowling_pure.sp (#3900), trivia_hud_pure.sp (#6912: where the question of a Trivia Blitz goes) and rearm.sp
// (#3742, #6912). Which modes refuse Change Class, which maps play Valve's VS Saxton
// Hale, which items Bowling refuses, and a player without weapons gets them back. Randomizer itself is not here:
// plain TF2 gives the weapons at the respawn.
#pragma semicolon 1
#pragma newdecls required

#include <sourcemod>
#include <sdktools>
#include <tf2>
#include <tf2_stocks>
#include <titan/common/hudplace>

#include "harness.sp"
#include "../titan-consumables/bossmode_pure.sp"
#include "../titan-consumables/bowling_pure.sp"
#include "../titan-consumables/modeclass_pure.sp"
#include "../titan-consumables/rearm.sp"
#include "../titan-consumables/trivia_hud_pure.sp"

public Plugin myinfo =
{
	name = "Titan tests: consumables by game mode",
	author = "Titan",
	description = "SourceMod tests of titan-consumables/modeclass_pure.sp, bossmode_pure.sp, bowling_pure.sp and rearm.sp",
	version = "1.0.0",
	url = "https://titan.tf"
};

public void OnPluginStart()
{
	Tests_Begin("titan-consumables-modes");
	Tests_Run("The mode titan-modes found", Test_Id);
	Tests_Run("Without titan-modes", Test_NoId);
	Tests_Run("Valve's VS Saxton Hale", Test_OfficialVSH);
	Tests_Run("The Hidden", Test_Hidden);
	Tests_Run("The pins of Bowling", Test_Bowling);
	Tests_Run("A player without weapons", Test_Rearm);
	Tests_Run("The question of a Trivia Blitz", Test_TriviaHud);
	Tests_End();
}

public void Test_Id()
{
	AssertTrue("Gun Game picks the class", ModeClass_Picks("gungame", "", "koth_viaduct"));
	AssertTrue("Randomizer picks the class", ModeClass_Picks("randomizer", "", "koth_viaduct"));
	AssertTrue("Class Wars picks the class", ModeClass_Picks("class-wars", "", "arena_well"));
	AssertTrue("TF2Ware picks the class", ModeClass_Picks("tf2ware", "", "tf2ware_ultimate"));
	AssertTrue("WarioWare picks the class", ModeClass_Picks("warioware", "", "warioware_redux_v6rc"));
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
	AssertTrue("a warioware_ map", ModeClass_Picks("", "", "warioware_redux_v6rc"));
	AssertFalse("a normal server", ModeClass_Picks("", "", "koth_viaduct"));
	AssertFalse("gg_ inside a name", ModeClass_Picks("", "", "koth_egg_final"));
	AssertFalse("an x1000 server", ModeClass_Picks("", "x1000", "koth_viaduct"));
}

public void Test_OfficialVSH()
{
	AssertTrue("the type of its maps", BossMode_IsOfficialVSH("Official VS Saxton Hale"));
	AssertFalse("the plugin's mode asks the plugin", BossMode_IsOfficialVSH("VS Saxton Hale"));
	AssertFalse("Freak Fortress asks its plugin", BossMode_IsOfficialVSH("Freak Fortress x10"));
	AssertFalse("Deathrun", BossMode_IsOfficialVSH("Deathrun"));
	AssertFalse("no type", BossMode_IsOfficialVSH(""));
}

public void Test_TriviaHud()
{
	AssertTrue("a Legend's text has the place", Trivia_HudCovers(-1.0, TITAN_HUD_TOP_Y));
	AssertTrue("one that ends in it", Trivia_HudCovers(-1.0, TITAN_HUD_TOP_Y - 0.07));
	AssertFalse("news stand under it", Trivia_HudCovers(-1.0, TITAN_HUD_NEWS_Y));
	AssertFalse("one at the side", Trivia_HudCovers(0.03, TITAN_HUD_TOP_Y));
	AssertTrue("taken: under the other text", Trivia_HudY(12.0, 11.0) == TITAN_HUD_NEWS_Y);
	AssertTrue("free again: at the top", Trivia_HudY(12.0, 12.0) == TITAN_HUD_TOP_Y);
}

public void Test_Hidden()
{
	AssertTrue("the Hidden stays the Hidden", ModeClass_Refuses("The Hidden", 3, 0));
	AssertTrue("no Spy on RED", ModeClass_Refuses("The Hidden", 2, 8));
	AssertFalse("RED can use the item", ModeClass_Refuses("The Hidden", 2, 0));
	AssertFalse("RED can be a Medic", ModeClass_Refuses("The Hidden", 2, 5));
	AssertFalse("a Spy on a normal server", ModeClass_Refuses("x1000", 3, 8));
}

public void Test_Bowling()
{
	AssertTrue("the Nuke", Bowling_Stops("Bowling", "Item_Nuke"));
	AssertTrue("the Thanos Snap", Bowling_Stops("Bowling", "Item_ThanosSnap"));
	AssertTrue("the last of the list", Bowling_Stops("Bowling", "Item_BeSaxtonHale"));
	AssertTrue("a legend's egg", Bowling_Stops("Bowling", "Item_LegendEgg7"));
	AssertTrue("a player who is a legend", Bowling_Stops("Bowling", "Item_BeLegend1"));
	AssertFalse("the Dud Nuke hurts nobody", Bowling_Stops("Bowling", "Item_DudNuke"));
	AssertFalse("the Beast Soul is no boss", Bowling_Stops("Bowling", "Item_BeastSoul"));
	AssertFalse("the Party Popper", Bowling_Stops("Bowling", "Item_PartyPopper"));
	AssertFalse("a Nuke on a normal server", Bowling_Stops("x1000", "Item_Nuke"));
	AssertFalse("no type", Bowling_Stops("", "Item_Nuke"));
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
	bool upright = !Rearm_Crouched(client);
	SetEntityFlags(client, GetEntityFlags(client) | FL_DUCKING);
	Rearm_Respawn(client);
	bool crouched = Rearm_Crouched(client) && GetEntProp(client, Prop_Send, "m_bDucked") != 0;
	KickClient(client);
	AssertTrue("who stood is put back upright", upright);
	AssertTrue("who crouched is put back crouched", crouched);
	AssertTrue("the bot is alive", alive);
	AssertFalse("it has weapons", atSpawn);
	AssertTrue("without weapons it is found", stripped);
	AssertTrue("it lives on", lives);
	AssertFalse("and has weapons again", after);
}
