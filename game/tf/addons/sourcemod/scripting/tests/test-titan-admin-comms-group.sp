// Tests of mutes and gags for a whole group, such as `sm_mute @all` (titan-admin/comms_group.sp). Run by
// `bun run game:test:sm`. The accounts are made up.
#pragma semicolon 1
#pragma newdecls required

#include <sourcemod>
#include <titan/common/hold-file>

#include "harness.sp"

#define TITAN_CHAT_TAG ""
#define GAG_KEY "0:76561190000000001"
#define MUTE_KEY "1:76561190000000001"
#define OTHER_KEY "1:76561190000000002"

#include "../titan-admin/comms_group.sp"

public Plugin myinfo =
{
	name = "Titan tests: group mutes",
	author = "Titan",
	description = "SourceMod tests of titan-admin/comms_group.sp",
	version = "1.0.0",
	url = "https://titan.tf"
};

public void OnPluginStart()
{
	Tests_Begin("titan-admin-comms-group");
	CommsGroup_Load();
	Tests_Run("it ends, and a shorter one does not shorten it", Test_End);
	Tests_Run("lifted for one player", Test_Lift);
	Tests_Run("lifted for everybody, one kind only", Test_LiftAll);
	Tests_Run("it outlives the plugin, and so does the lift", Test_Reload);
	CommsGroup_LiftAll('0' + COMMS_GAG);
	CommsGroup_LiftAll('0' + COMMS_MUTE);
	CommsGroup_Save();
	Tests_End();
}

void Test_End()
{
	int now = GetTime();
	AssertEq("nobody yet", CommsGroup_End(MUTE_KEY, now), 0);
	CommsGroup_Hold(MUTE_KEY, now + 600);
	CommsGroup_Hold(MUTE_KEY, now + 60);
	AssertEq("the longer one", CommsGroup_End(MUTE_KEY, now), now + 600);
	AssertEq("not the gag", CommsGroup_End(GAG_KEY, now), 0);
	AssertEq("it ended", CommsGroup_End(MUTE_KEY, now + 600), 0);
	AssertEq("and is forgotten", CommsGroup_End(MUTE_KEY, now), 0);
}

void Test_Lift()
{
	int now = GetTime();
	CommsGroup_Hold(MUTE_KEY, now + 600);
	CommsGroup_Hold(OTHER_KEY, now + 600);
	CommsGroup_Lift(MUTE_KEY);
	AssertEq("lifted", CommsGroup_End(MUTE_KEY, now), 0);
	AssertEq("the other stays", CommsGroup_End(OTHER_KEY, now), now + 600);
}

void Test_LiftAll()
{
	int now = GetTime();
	CommsGroup_Hold(GAG_KEY, now + 600);
	CommsGroup_Hold(MUTE_KEY, now + 600);
	CommsGroup_Hold(OTHER_KEY, now + 600);
	CommsGroup_LiftAll('0' + COMMS_MUTE);
	AssertEq("the first mute", CommsGroup_End(MUTE_KEY, now), 0);
	AssertEq("the second mute", CommsGroup_End(OTHER_KEY, now), 0);
	AssertEq("the gag stays", CommsGroup_End(GAG_KEY, now), now + 600);
}

void Test_Reload()
{
	int now = GetTime();
	CommsGroup_Hold(MUTE_KEY, now + 600);
	CommsGroup_Hold(OTHER_KEY, now + 600);
	CommsGroup_Save();
	CommsGroup_Load();
	AssertEq("still there", CommsGroup_End(MUTE_KEY, now), now + 600);
	CommsGroup_Lift(MUTE_KEY);
	CommsGroup_Save();
	CommsGroup_Load();
	AssertEq("still lifted", CommsGroup_End(MUTE_KEY, now), 0);
	AssertEq("the other is still there", CommsGroup_End(OTHER_KEY, now), now + 600);
}
