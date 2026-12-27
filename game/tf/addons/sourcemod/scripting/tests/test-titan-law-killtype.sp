// Tests of a rule's kill types (include/titan/law/killtype.inc): a headshot is
// a headshot with every rifle (titantf/titan#3234).
#pragma semicolon 1
#pragma newdecls required

#include <sourcemod>
#include <titan/law/filter>
#include <titan/law/killtype>

#include "harness.sp"

#define HEADSHOT 1
#define BACKSTAB 2
#define THROUGH 14
#define DECAP 51

public Plugin myinfo =
{
	name = "Titan tests: a rule's kill types",
	author = "Titan",
	description = "SourceMod tests of titan/law/killtype.inc",
	version = "1.0.0",
	url = "https://titan.tf"
};

public void OnPluginStart()
{
	Tests_Begin("titan-law-killtype");
	Tests_Run("headshot goals", Test_Headshots);
	Tests_Run("one kind by name", Test_OneKind);
	Tests_Run("not by headshot", Test_None);
	Tests_End();
}

void Test_Headshots()
{
	LawIdSet set;
	set.any[0] = HEADSHOT;
	set.anyCount = 1;
	AssertTrue("the Sniper Rifle", Law_KillTypeMatches(set, HEADSHOT));
	AssertTrue("the Machina, through a player", Law_KillTypeMatches(set, THROUGH));
	AssertTrue("the Bazaar Bargain", Law_KillTypeMatches(set, DECAP));
	AssertFalse("a backstab", Law_KillTypeMatches(set, BACKSTAB));
	AssertFalse("a body shot", Law_KillTypeMatches(set, 0));
}

void Test_OneKind()
{
	LawIdSet set;
	set.any[0] = DECAP;
	set.anyCount = 1;
	AssertTrue("the head came off", Law_KillTypeMatches(set, DECAP));
	AssertFalse("a plain headshot", Law_KillTypeMatches(set, HEADSHOT));
}

void Test_None()
{
	LawIdSet set;
	AssertTrue("no rule", Law_KillTypeMatches(set, DECAP));
	set.none[0] = HEADSHOT;
	set.noneCount = 1;
	AssertFalse("a plain headshot", Law_KillTypeMatches(set, HEADSHOT));
	AssertFalse("the Bazaar Bargain", Law_KillTypeMatches(set, DECAP));
	AssertTrue("a body shot", Law_KillTypeMatches(set, 0));
}
