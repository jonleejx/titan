// Test plugin of vote-leave.sh (titantf/titan#3150). `vote_leave <name>` asks three bots: the first votes and leaves,
// the second votes, and the vote must wait for the third. The third leaves right after the end of the vote.
#pragma semicolon 1
#pragma newdecls required
#include <sourcemod>
#include <nativevotes>

#define VOTERS 3

public Plugin myinfo = { name = "Vote leave test" };

static char g_sRun[32];
static int g_iVoter[VOTERS]; // user ids
static bool g_bOpen;

public void OnPluginStart()
{
	RegServerCmd("vote_leave", Command_Run);
}

public void OnConfigsExecuted()
{
	LogMessage("Vote leave test: ready");
}

public Action Command_Run(int args)
{
	GetCmdArg(1, g_sRun, sizeof(g_sRun));
	int voters[VOTERS];
	int count;
	for (int i = 1; i <= MaxClients && count < VOTERS; i++)
	{
		if (IsClientInGame(i) && IsFakeClient(i) && !IsClientSourceTV(i))
		{
			g_iVoter[count] = GetClientUserId(i);
			voters[count++] = i;
		}
	}
	if (count < VOTERS)
	{
		LogMessage("Vote leave test: %s: only %d bots", g_sRun, count);
		return Plugin_Handled;
	}
	NativeVote vote = new NativeVote(Handler_Vote, NativeVotesType_Custom_YesNo);
	vote.SetDetails("Test");
	g_bOpen = vote.DisplayVote(voters, count, 20);
	LogMessage("Vote leave test: %s: started %d", g_sRun, g_bOpen);
	CreateTimer(1.0, Timer_Vote, 0);
	CreateTimer(2.0, Timer_Leave, 0);
	CreateTimer(3.0, Timer_Vote, 1);
	CreateTimer(5.0, Timer_Look);
	CreateTimer(6.0, Timer_Vote, 2);
	CreateTimer(8.0, Timer_Leave, 2);
	CreateTimer(9.0, Timer_Done);
	return Plugin_Handled;
}

public Action Timer_Vote(Handle timer, int voter)
{
	int client = GetClientOfUserId(g_iVoter[voter]);
	if (client > 0 && g_bOpen)
	{
		FakeClientCommand(client, "vote 0 option1");
	}
	return Plugin_Stop;
}

public Action Timer_Leave(Handle timer, int voter)
{
	int client = GetClientOfUserId(g_iVoter[voter]);
	if (client > 0)
	{
		KickClient(client);
	}
	return Plugin_Stop;
}

public Action Timer_Look(Handle timer)
{
	LogMessage("Vote leave test: %s: %s while the third player has not voted", g_sRun, g_bOpen ? "open" : "closed");
	return Plugin_Stop;
}

public Action Timer_Done(Handle timer)
{
	LogMessage("Vote leave test: %s: done, vote %s", g_sRun, g_bOpen ? "open" : "closed");
	return Plugin_Stop;
}

public int Handler_Vote(NativeVote vote, MenuAction action, int param1, int param2)
{
	switch (action)
	{
		case MenuAction_VoteEnd:
		{
			int winning;
			int total;
			NativeVotes_GetInfo(param2, winning, total);
			g_bOpen = false;
			LogMessage("Vote leave test: %s: ended with %d votes", g_sRun, total);
			vote.DisplayPass("Test");
		}
		case MenuAction_VoteCancel:
		{
			g_bOpen = false;
			LogMessage("Vote leave test: %s: cancelled, reason %d", g_sRun, param1);
			vote.DisplayFail(NativeVotesFail_NotEnoughVotes);
		}
		case MenuAction_End:
		{
			vote.Close();
		}
	}
	return 0;
}
