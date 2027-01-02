// In-server tests of include/titan/common/effect-range.inc (titantf/titan#3639): a trail goes away for a player who is
// far from its wearer, comes back when they are near, and does not flicker at the edge.
// Run: game/tests/plugin-tests.sh "titan-effect-range" <out>.
#pragma semicolon 1
#pragma newdecls required

#include <sourcemod>
#include <sdktools>
#include <titan/common/effect-range>
#include "harness.sp"

int s_iWearer, s_iViewer;

public Plugin myinfo =
{
	name = "test-titan-effect-range",
	author = "titan.tf",
	description = "Tests of titan/common/effect-range.inc",
	version = "1.0.0"
};

public void OnPluginStart()
{
	Tests_Begin("titan-effect-range");
	s_iWearer = CreateFakeClient("range wearer");
	s_iViewer = CreateFakeClient("range viewer");
	CreateTimer(3.0, Timer_Start);
}

Action Timer_Start(Handle timer)
{
	Tests_Run("the edge", Test_Edge);
	Tests_Run("near, far and back", Test_Moves);
	Tests_Run("read every half second only", Test_Waits);
	Tests_Run("own trail and no player", Test_Never);
	Tests_End();
	return Plugin_Stop;
}

void Test_Edge()
{
	AssertTrue("2400 units shows", !Titan_IsEffectRangeOver(2400.0 * 2400.0, true));
	AssertTrue("2600 units stays when it showed", !Titan_IsEffectRangeOver(2600.0 * 2600.0, false));
	AssertTrue("2600 units stays away when it was away", Titan_IsEffectRangeOver(2600.0 * 2600.0, true));
	AssertTrue("2800 units is too far", Titan_IsEffectRangeOver(2800.0 * 2800.0, false));
}

void Test_Moves()
{
	AssertTrue("the two bots are in the game", s_iWearer > 0 && s_iViewer > 0 && IsClientInGame(s_iWearer) && IsClientInGame(s_iViewer));
	AssertTrue("near", !Far(100.0));
	AssertTrue("the edge, from near", !Far(2600.0));
	AssertTrue("far", Far(3000.0));
	AssertTrue("the edge, from far", Far(2600.0));
	AssertTrue("near again", !Far(2400.0));
}

void Test_Waits()
{
	AssertTrue("near", !Far(100.0));
	Place(s_iViewer, 5000.0);
	AssertTrue("the last answer counts for half a second", !Titan_IsEffectTooFar(s_iWearer, s_iViewer));
	Titan_ForgetEffectRange(s_iWearer);
	AssertTrue("then the new one", Titan_IsEffectTooFar(s_iWearer, s_iViewer));
}

void Test_Never()
{
	AssertTrue("far from each other", Far(5000.0));
	AssertTrue("never the own trail", !Titan_IsEffectTooFar(s_iWearer, s_iWearer));
	AssertTrue("no wearer", !Titan_IsEffectTooFar(0, s_iViewer) && !Titan_IsEffectTooFar(-1, s_iViewer));
	AssertTrue("no viewer", !Titan_IsEffectTooFar(s_iWearer, 0) && !Titan_IsEffectTooFar(s_iWearer, MaxClients + 1));
	KickClient(s_iViewer);
}

static bool Far(float units)
{
	Place(s_iWearer, 0.0);
	Place(s_iViewer, units);
	Titan_ForgetEffectRange(s_iWearer);
	return Titan_IsEffectTooFar(s_iWearer, s_iViewer);
}

static void Place(int client, float x)
{
	float at[3];
	at[0] = x;
	TeleportEntity(client, at, NULL_VECTOR, NULL_VECTOR);
}
