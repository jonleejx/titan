// Test plugin of slender-vote.sh: logs when Slender Fortress starts its boss pack vote (titantf/titan#1992). Then all
// bots but one vote and one of the voters leaves: the vote has to stay open for the last one (titantf/titan#3125).
#pragma semicolon 1
#pragma newdecls required
#include <sourcemod>

native bool NativeVotes_IsVoteInProgress();

public Plugin myinfo = { name = "Slender vote test" };

public void OnPluginStart()
{
	// NativeVotes sends this event before it counts a vote. With bots only nobody listens to it: the game then makes no
	// event, and NativeVotes stops there without counting.
	HookEvent("vote_cast", Event_VoteCast);
}

void Event_VoteCast(Event event, const char[] name, bool dontBroadcast)
{
	LogMessage("Slender vote test: a vote for option %d", event.GetInt("vote_option") + 1);
}

public void OnConfigsExecuted()
{
	ConVar minutes = FindConVar("sf2_boss_profile_pack_endvote_start");
	LogMessage("Slender vote test: ready, vote at %d minute(s) left", minutes == null ? -1 : minutes.IntValue);
}

public void SF2_OnBossPackVoteStart()
{
	int left;
	GetMapTimeLeft(left);
	LogMessage("Slender vote test: vote started with %d seconds left", left);
	CreateTimer(1.0, Timer_VoteAndLeave);
}

public Action Timer_VoteAndLeave(Handle timer)
{
	int first, last, votes;
	for (int i = 1; i <= MaxClients; i++)
	{
		if (!IsClientInGame(i) || !IsFakeClient(i) || IsClientSourceTV(i))
		{
			continue;
		}
		if (last > 0)
		{
			FakeClientCommand(last, "vote 0 option1");
			votes++;
		}
		first = first > 0 ? first : i;
		last = i;
	}
	LogMessage("Slender vote test: %d voted, one did not, open before: %d", votes, NativeVotes_IsVoteInProgress());
	if (votes > 0)
	{
		KickClient(first, "slender vote test");
	}
	// NativeVotes calls a vote running for five more seconds after its end.
	CreateTimer(8.0, Timer_StillOpen);
	return Plugin_Stop;
}

public Action Timer_StillOpen(Handle timer)
{
	LogMessage("Slender vote test: a voter left, open after: %d", NativeVotes_IsVoteInProgress());
	return Plugin_Stop;
}
