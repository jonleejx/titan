// Tests of titan-consumables/respawn_pure.sp (#3734): the items that respawn a player are
// refused in Super Zombie Fortress, where a respawn makes a survivor a zombie.
// Runs on a server: game/tests/plugin-tests.sh.
#pragma semicolon 1
#pragma newdecls required

#include <sourcemod>

#include "harness.sp"
#include "../titan-consumables/respawn_pure.sp"

public Plugin myinfo =
{
	name = "Titan tests: consumables that respawn a player",
	author = "Titan",
	description = "SourceMod tests of titan-consumables/respawn_pure.sp",
	version = "1.0.0",
	url = "https://titan.tf"
};

public void OnPluginStart()
{
	Tests_Begin("titan-consumables-respawn");
	Tests_Run("Super Zombie Fortress", Test_ZombieFortress);
	Tests_Run("Other modes", Test_OtherModes);
	Tests_End();
}

public void Test_ZombieFortress()
{
	AssertTrue("the Reanimator", Respawn_ChangesSide("Super Zombie Fortress", "Item_Reanimate"));
	AssertTrue("the Space Warp", Respawn_ChangesSide("Super Zombie Fortress", "Item_SpaceWarp"));
	AssertTrue("Change Class", Respawn_ChangesSide("Super Zombie Fortress", "Item_ChangeClass"));
	AssertTrue("Rise from the Dead", Respawn_ChangesSide("Super Zombie Fortress", "Item_RiseFromTheDead"));
	AssertFalse("the Random Teleport does not respawn", Respawn_ChangesSide("Super Zombie Fortress", "Item_RandomTeleport"));
	AssertFalse("the Call of Sentry does not respawn", Respawn_ChangesSide("Super Zombie Fortress", "Item_CallOfSentry"));
}

public void Test_OtherModes()
{
	AssertFalse("no server type", Respawn_ChangesSide("", "Item_Reanimate"));
	AssertFalse("Zombie Mod", Respawn_ChangesSide("Zombie Mod", "Item_ChangeClass"));
	AssertFalse("Freak Fortress", Respawn_ChangesSide("Freak Fortress x10", "Item_Reanimate"));
	AssertFalse("Slender Fortress has its own rules", Respawn_ChangesSide("Slender Fortress", "Item_SpaceWarp"));
}
