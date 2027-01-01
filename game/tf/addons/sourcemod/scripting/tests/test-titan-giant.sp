// Tests of the giant robot rule (include/titan/giant.inc, #812): a giant is a
// robot with TF2's miniboss flag or a giant's size, whatever its name, and a
// Sentry Buster is none. Run by `bun run game:test:sm`.
#pragma semicolon 1
#pragma newdecls required

#include <sourcemod>

#include "harness.sp"
#include <titan/giant>
#include <titan/minihats>

public Plugin myinfo =
{
	name = "Titan tests: titan giant",
	author = "Titan",
	description = "SourceMod tests of include/titan/giant.inc",
	version = "1.0.0",
	url = "https://titan.tf"
};

public void OnPluginStart()
{
	Tests_Begin("titan-giant");
	Tests_Run("Titan_IsGiantBy miniboss flag", Test_MiniBoss);
	Tests_Run("Titan_IsGiantBy giant size without the flag", Test_Size);
	Tests_Run("Titan_IsGiantBy plain robots", Test_Plain);
	Tests_Run("Titan_IsGiantBy Sentry Buster", Test_Buster);
	Tests_Run("Titan_IsBusterIcon", Test_BusterIcon);
	Tests_Run("Titan_GiantWeaponScale", Test_WeaponScale);
	Tests_Run("Titan_GiantHandScale", Test_HandScale);
	Tests_Run("Titan_WeaponDropHeight", Test_DropHeight);
	Tests_Run("Titan_ModelScale", Test_ModelScale);
	Tests_Run("mini hats of one bone", Test_MiniHats);
	Tests_End();
}

void Test_MiniBoss()
{
	// A custom popfile's giant named "Big Heavy Bob": the flag is enough.
	AssertTrue("flag, stock giant size", Titan_IsGiantBy(true, 1.75, false));
	AssertTrue("flag, normal size", Titan_IsGiantBy(true, 1.0, false));
}

void Test_Size()
{
	AssertTrue("1.75 (TF2's giant size)", Titan_IsGiantBy(false, 1.75, false));
	AssertTrue("1.5 (the threshold)", Titan_IsGiantBy(false, TITAN_GIANT_MIN_SCALE, false));
	AssertTrue("2.5", Titan_IsGiantBy(false, 2.5, false));
}

void Test_Plain()
{
	// A normal robot named "Giant Slayer" is no giant: the name is never read.
	AssertFalse("normal size", Titan_IsGiantBy(false, 1.0, false));
	AssertFalse("a little bigger", Titan_IsGiantBy(false, 1.3, false));
	AssertFalse("small", Titan_IsGiantBy(false, 0.5, false));
}

void Test_Buster()
{
	AssertFalse("miniboss and big", Titan_IsGiantBy(true, 1.75, true));
	AssertFalse("normal size", Titan_IsGiantBy(false, 1.0, true));
}

void Test_BusterIcon()
{
	AssertTrue("TF2's own", Titan_IsBusterIcon("sentry_buster"));
	AssertTrue("a mission's own", Titan_IsBusterIcon("sentry_buster_peppered"));
	AssertTrue("any case", Titan_IsBusterIcon("Sentry_Buster"));
	AssertFalse("a robot that hunts tanks", Titan_IsBusterIcon("soldier_tankbuster_giant"));
	AssertFalse("plain robot", Titan_IsBusterIcon("demo"));
	AssertFalse("no icon", Titan_IsBusterIcon(""));
}

void Test_WeaponScale()
{
	AssertTrue("a giant's size is kept", Titan_GiantWeaponScale(1.75) == 1.75);
	AssertTrue("a small giant's weapon is normal", Titan_GiantWeaponScale(0.5) == 1.0);
	AssertTrue("capped", Titan_GiantWeaponScale(9.0) == TITAN_GIANT_WEAPON_MAX);
}

/** A model of one bone is seen at the square of its scale, so it gets the root (titan/onebone.inc). */
void Test_ModelScale()
{
	static const char sword[] = "models/weapons/c_models/c_claymore/c_claymore.mdl";
	float drawn = Titan_ModelScale(sword, 1.75);
	AssertTrue("a giant's sword of one bone is seen at 1.75", FloatAbs(drawn * drawn - 1.75) < 0.001);
	AssertTrue("its own size stays", Titan_ModelScale(sword, 1.0) == 1.0);
	AssertTrue("many bones", Titan_ModelScale("models/player/heavy.mdl", 1.75) == 1.75);
	AssertTrue("a static prop", Titan_ModelScale("models/props_gameplay/orange_cone001.mdl", 0.6) == 0.6);
	AssertTrue("no such file", Titan_ModelScale("models/titan_no_such_model.mdl", 2.0) == 2.0);
}

/** The rows of titan/minihats.inc name the hats of one bone as their models are (#6858). */
void Test_MiniHats()
{
	for (int row = 0; row < MiniHat_Count(); row++)
	{
		char model[80];
		MiniHat_Model(row, model, sizeof(model));
		AssertTrue(model, Titan_ModelScale(model, 0.25) == MiniHat_Scale(row, 0.25));
	}
}

void Test_HandScale()
{
	AssertTrue("normal player", Titan_GiantHandScale(1.75, 1.0, 1.0) == 1.75);
	AssertTrue("a bigger body needs less", Titan_GiantHandScale(3.0, 2.0, 1.0) == 1.5);
	AssertTrue("a body bigger than the giant keeps its own hands", Titan_GiantHandScale(1.75, 3.5, 1.0) == 1.0);
	AssertTrue("bigger own hands stay", Titan_GiantHandScale(1.75, 1.0, 2.0) == 2.0);
	AssertTrue("small own hands grow too", Titan_GiantHandScale(1.75, 1.0, 0.5) == 1.75);
}

void Test_DropHeight()
{
	AssertTrue("normal weapon", Titan_WeaponDropHeight(1.0, -50.0) == TITAN_WEAPON_DROP_HEIGHT);
	AssertTrue("a small giant weapon stays at the normal height", Titan_WeaponDropHeight(1.75, -8.0) == TITAN_WEAPON_DROP_HEIGHT);
	AssertTrue("a deep one is raised clear of the floor", Titan_WeaponDropHeight(2.0, -30.0) == 60.0 + TITAN_WEAPON_FLOOR_GAP);
}
