// Tests of the look of the robots' bomb at a wave start (titan-mvm/wave-flag-pure.sp): a holiday
// that ends while the map is running gives the bomb its own model back. Run by `bun run game:test:sm`.
#pragma semicolon 1
#pragma newdecls required

#include <sourcemod>

#include "harness.sp"
#include "../titan-mvm/wave-flag-pure.sp"

public Plugin myinfo =
{
	name = "Titan tests: titan-mvm bomb look",
	author = "Titan",
	description = "SourceMod tests of titan-mvm/wave-flag-pure.sp",
	version = "1.0.0",
	url = "https://titan.tf"
};

public void OnPluginStart()
{
	Tests_Begin("titan-mvm-bomb");
	Tests_Run("Wave_BombLook", Test_BombLook);
	Tests_End();
}

void Test_BombLook()
{
	AssertTrue("2 January 15:59, first wave: the gift", Wave_BombLook(true, false) == BombLook_Holiday);
	AssertTrue("2 January 15:59, next wave: still the gift", Wave_BombLook(true, true) == BombLook_Holiday);
	AssertTrue("2 January 16:00, same map: the bomb again", Wave_BombLook(false, true) == BombLook_Own);
	AssertTrue("no holiday, never changed: left alone", Wave_BombLook(false, false) == BombLook_Keep);
}
