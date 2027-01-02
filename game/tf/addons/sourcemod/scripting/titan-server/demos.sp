// titan-server: records the games with SourceTV (#259), off while titan_demos is 0.
//
// It only starts and stops the engine's own recording, one new file in demos/ per map and about every
// hour. game/server/demo-upload.py, next to the game, compresses and uploads the files while nobody plays,
// deletes them and keeps the folder small. Without that script there is no recording.
//
// SourceTV needs a slot, so the host decides if it is there (TITAN_SOURCETV, game/server/DEMOS.md).
// Never with voice chat on: the engine gives SourceTV every voice and the demo would keep it.
#include "demos-pure.sp"

#define DEMOS_ALIVE "demos/uploader.ok"  // demo-upload.py touches it every minute, not on a full disk
#define DEMOS_TICK 20.0
#define DEMOS_ASK_AGAIN 600              // seconds after an answer that was not "enabled"

static ConVar g_cvDemos;
static ConVar s_cvVoiceEnable;
static char s_sDemo[128];     // the file that is recorded now, "" for none
static bool s_bDemoSeen;      // and it is on the disk
static int s_iDemoStart;
static int s_iDemoHumanAt;    // when somebody was last in game
static int s_iDemoAskAt;
static int s_iDemoMap;        // counts maps: an answer for an earlier one is ignored
static char s_sDemoWhy[96];   // the reason in the log, said once

void Demos_Init()
{
	g_cvDemos = CreateConVar("titan_demos", "0", "1 = record games with SourceTV while somebody plays, when titan.tf asks for it. Needs TITAN_SOURCETV=1 on the host. 0 stops a recording at once.", _, true, 0.0, true, 1.0);
	g_cvDemos.AddChangeHook(Demos_OnCvarChanged);
	s_cvVoiceEnable = FindConVar("sv_voiceenable");
	if (s_cvVoiceEnable != null)
	{
		s_cvVoiceEnable.AddChangeHook(Demos_OnCvarChanged);
	}
	HookEvent("teamplay_round_win", Demos_OnRoundEnd, EventHookMode_PostNoCopy);
	HookEvent("mvm_wave_complete", Demos_OnRoundEnd, EventHookMode_PostNoCopy);
	HookEvent("mvm_wave_failed", Demos_OnRoundEnd, EventHookMode_PostNoCopy);
}

/** titan_demos off or voice chat on: stop now, not at the next look. */
public void Demos_OnCvarChanged(ConVar convar, const char[] oldValue, const char[] newValue)
{
	if (s_sDemo[0] != '\0' && !Demos_MayRecord())
	{
		Demos_Stop();
	}
}

/** SourceTV stays as the server was started: switched on later it takes a player's slot. */
static bool Demos_KeepSourceTv()
{
	bool tv = GetCommandLineParamInt("+tv_enable", 0) == 1;
	Demos_SetInt("tv_enable", tv ? 1 : 0);
	return tv;
}

/** Every map. */
void Demos_OnConfigsExecuted()
{
	if (!Demos_KeepSourceTv())
	{
		return;
	}
	// As measured in game/tests/demo-cost.sh: nobody can connect to watch.
	Demos_SetInt("tv_autorecord", 0);
	Demos_SetInt("tv_maxclients", 0);
	Demos_SetInt("tv_delay", 0);
	Demos_SetInt("tv_snapshotrate", 16);
	Demos_SetInt("tv_transmitall", 1);
	Demos_SetInt("tv_relayvoice", 0);
	s_iDemoAskAt = 0;
	CreateTimer(DEMOS_TICK, Timer_Demos, _, TIMER_REPEAT | TIMER_FLAG_NO_MAPCHANGE);
}

static void Demos_SetInt(const char[] name, int value)
{
	ConVar cv = FindConVar(name);
	if (cv != null)
	{
		cv.SetInt(value, true, false);
	}
}

void Demos_OnMapEnd()
{
	s_iDemoMap++;
	Demos_Stop();
	Demos_KeepSourceTv(); // some map configs switch it off for the next map
}

void Demos_OnPluginEnd()
{
	Demos_Stop();
}

public Action Timer_Demos(Handle timer)
{
	if (s_sDemo[0] == '\0' && !g_cvDemos.BoolValue)
	{
		return Plugin_Continue;
	}
	int now = GetTime();
	if (Server_CountHumans() > 0)
	{
		s_iDemoHumanAt = now;
	}
	bool may = Demos_MayRecord();
	if (s_sDemo[0] == '\0')
	{
		if (may && s_iDemoHumanAt == now && now >= s_iDemoAskAt && g_bApi)
		{
			s_iDemoAskAt = now + DEMOS_ASK_AGAIN;
			TitanAPI_Get("/demos/config", null, Demos_OnConfig, s_iDemoMap);
		}
	}
	else if (!may || Demos_IsOver(now - s_iDemoStart, now - s_iDemoHumanAt, false))
	{
		Demos_Stop();
	}
	else if (!s_bDemoSeen && now - s_iDemoStart > 10)
	{
		s_bDemoSeen = FileExists(s_sDemo);
		if (!s_bDemoSeen)
		{
			LogError("Demos: the game did not write %s (#259)", s_sDemo);
			Demos_Stop();
			s_iDemoAskAt = now + DEMOS_ASK_AGAIN;
		}
	}
	return Plugin_Continue;
}

public void Demos_OnConfig(int httpStatus, JSON body, const char[] error, any data)
{
	JSONObject root = view_as<JSONObject>(body);
	if (data != s_iDemoMap || s_sDemo[0] != '\0' || httpStatus != 200 || root == null
		|| !root.HasKey("enabled") || root.IsNull("enabled") || !root.GetBool("enabled"))
	{
		return;
	}
	s_iDemoAskAt = 0;
	if (Server_CountHumans() > 0 && Demos_MayRecord())
	{
		Demos_Start();
	}
}

static void Demos_Start()
{
	char map[PLATFORM_MAX_PATH], name[120];
	s_iDemoStart = GetTime();
	s_iDemoHumanAt = s_iDemoStart;
	s_bDemoSeen = false;
	Server_GetMapName(map, sizeof(map));
	Demos_FileName(s_iDemoStart, g_sHostnameNoRegion, map, name, sizeof(name));
	FormatEx(s_sDemo, sizeof(s_sDemo), "demos/%s.dem", name);
	ServerCommand("tv_record \"%s\"", s_sDemo);
	LogMessage("Demos: recording %s", s_sDemo);
}

static void Demos_Stop()
{
	if (s_sDemo[0] == '\0')
	{
		return;
	}
	ServerCommand("tv_stoprecord");
	LogMessage("Demos: stopped %s after %d s", s_sDemo, GetTime() - s_iDemoStart);
	s_sDemo[0] = '\0';
}

/** A long map gets a new file between two rounds or waves, at the next look. */
public void Demos_OnRoundEnd(Event event, const char[] eventName, bool dontBroadcast)
{
	if (s_sDemo[0] != '\0' && Demos_IsOver(GetTime() - s_iDemoStart, 0, true))
	{
		Demos_Stop();
	}
}

static bool Demos_MayRecord()
{
	if (!g_cvDemos.BoolValue)
	{
		return false;
	}
	char why[sizeof(s_sDemoWhy)];
	if (Server_CountSourceTV() == 0)
	{
		strcopy(why, sizeof(why), "SourceTV is not here (game/server/DEMOS.md)");
	}
	else if (s_cvVoiceEnable == null || s_cvVoiceEnable.BoolValue)
	{
		strcopy(why, sizeof(why), "voice chat is on and the demo would keep it");
	}
	else if (!Demos_UploaderRuns(GetFileTime(DEMOS_ALIVE, FileTime_LastChange), GetTime()))
	{
		strcopy(why, sizeof(why), "titan-demo-upload does not run, or the disk is full");
	}
	if (!StrEqual(why, s_sDemoWhy))
	{
		strcopy(s_sDemoWhy, sizeof(s_sDemoWhy), why);
		if (why[0] != '\0')
		{
			LogMessage("Demos: no recording, %s", why);
		}
	}
	return why[0] == '\0';
}
