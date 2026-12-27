// Tests of titan-mvm/wave-afk-back-pure.sp (#3185): who leaves in a wave and comes back in it keeps
// the seconds from before, once, and nobody else gets them.
// Run by `bun run game:test:sm`.
#pragma semicolon 1
#pragma newdecls required

#include <sourcemod>

#include "harness.sp"
#include "../titan-mvm/wave-afk-pure.sp"
#include "../titan-mvm/wave-afk-back-pure.sp"

#define ONE "76561190000000001"
#define TWO "76561190000000002"

public Plugin myinfo =
{
	name = "Titan tests: titan-mvm back in a wave",
	author = "Titan",
	description = "SourceMod tests of titan-mvm/wave-afk-back-pure.sp",
	version = "1.0.0",
	url = "https://titan.tf"
};

public void OnPluginStart()
{
	Tests_Begin("titan-mvm-wave-back");
	Tests_Run("the time before the return counts", Test_Back);
	Tests_Run("AFK time from before counts too", Test_AfkBefore);
	Tests_Run("two breaks in one wave, one of them before the seconds were given back", Test_Twice);
	Tests_Run("the seconds are given back once", Test_Once);
	Tests_Run("the next player in the slot gets nothing", Test_Other);
	Tests_End();
}

static void Play(WaveAway player, int seconds, bool input)
{
	for (int i = 0; i < seconds; i++)
	{
		player.Second(true, input, false);
	}
}

static void Is(WaveAway player, int afk, int alive)
{
	AssertEq("seconds AFK", player.afk, afk);
	AssertEq("seconds alive", player.alive, alive);
}

void Test_Back()
{
	StringMap left = new StringMap();
	WaveAway before, after;
	Play(before, WAVE_AFK_JOIN + 200, true);
	WaveAway_Leaves(left, ONE, before);
	// 15 seconds for joining, then 40 without input until the wave ends.
	Play(after, WAVE_AFK_JOIN + 40, false);
	AssertTrue("on its own it is too long", WaveAway_TooLong(after.afk, after.alive));
	AssertTrue("there are seconds", WaveAway_ComesBack(left, ONE, after));
	Is(after, 40, 240);
	AssertFalse("with the time before it is not", WaveAway_TooLong(after.afk, after.alive));
	delete left;
}

void Test_AfkBefore()
{
	StringMap left = new StringMap();
	WaveAway before, after;
	Play(before, WAVE_AFK_JOIN + 200, false);
	WaveAway_Leaves(left, ONE, before);
	WaveAway_ComesBack(left, ONE, after);
	Play(after, WAVE_AFK_JOIN + 40, true);
	Is(after, 200, 240);
	AssertTrue("still too long", WaveAway_TooLong(after.afk, after.alive));
	delete left;
}

void Test_Twice()
{
	StringMap left = new StringMap();
	WaveAway first, second, third;
	Play(first, WAVE_AFK_JOIN + 100, true);
	WaveAway_Leaves(left, ONE, first);
	WaveAway_Leaves(left, ONE, second); // gone again while they loaded
	WaveAway_ComesBack(left, ONE, third);
	Play(third, WAVE_AFK_JOIN + 20, true);
	WaveAway_Leaves(left, ONE, third);
	WaveAway last;
	WaveAway_ComesBack(left, ONE, last);
	Is(last, 0, 120);
	delete left;
}

void Test_Once()
{
	StringMap left = new StringMap();
	WaveAway player, back;
	Play(player, WAVE_AFK_JOIN + 50, true);
	WaveAway_Leaves(left, ONE, player);
	AssertTrue("the first time", WaveAway_ComesBack(left, ONE, back));
	AssertFalse("not again", WaveAway_ComesBack(left, ONE, back));
	Is(back, 0, 50);
	delete left;
}

void Test_Other()
{
	StringMap left = new StringMap();
	WaveAway player, next;
	Play(player, WAVE_AFK_JOIN + 50, true);
	WaveAway_Leaves(left, ONE, player);
	AssertFalse("another player", WaveAway_ComesBack(left, TWO, next));
	Is(next, 0, 0);
	delete left;
}
