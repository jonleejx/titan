// Runs titan-server/afkvotes.sp alone for vote-leave.sh (titantf/titan#3150). Unloading it is the test without the fix.
#pragma semicolon 1
#pragma newdecls required
#include <sourcemod>
#include <sdktools>
#undef REQUIRE_PLUGIN
#define TITAN_AFK_WATCH
#include <titan/afk>
#define REQUIRE_PLUGIN

public Plugin myinfo = { name = "Vote leave fix" };

void Status_OnAfkChanged(int client)
{
	LogMessage("Vote leave fix: %N changed", client);
}

#include "titan-server/afkvotes.sp"

public APLRes AskPluginLoad2(Handle myself, bool late, char[] error, int max)
{
	AfkVotes_MarkOptional();
	return APLRes_Success;
}

public void OnPluginStart()
{
	AfkVotes_Init();
}

public void OnConfigsExecuted()
{
	AfkVotes_OnConfigsExecuted();
}

public void OnClientDisconnect(int client)
{
	AfkVotes_OnClientDisconnect(client);
}
