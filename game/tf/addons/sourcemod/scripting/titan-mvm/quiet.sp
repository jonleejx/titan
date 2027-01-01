// titan-mvm: fewer effects on a map that crashed players' games (#1453). Included by titan-mvm.sp and by
// tests/test-titan-mvm-quiet.sp.
//
// In the crash files of Machine Attacks episode 7 the game's list of things to draw in one frame is full while it
// draws particles. On such a map the settings below are 0 and get their own value back when the map ends:
//   tf_useparticletracers      bullet streaks are a plain line, not a particle effect. TF2 has this setting on the
//                              server and sends it to every player. Hits and damage do not change.
//   titan_mvm_last, titan_mvm_charge, titan_robotweapons_enabled   outlines on the last robots, charged robots and
//                              the weapons robots drop: the other effects that came to the map just before the crash.

static const char s_QuietMaps[][] = { "mvm_ma_ep7_" }; // the start of the name, so every version of the map
static const char s_QuietCvars[][] = { "tf_useparticletracers", "titan_mvm_last", "titan_mvm_charge", "titan_robotweapons_enabled" };

static char s_sQuietWas[sizeof(s_QuietCvars)][16]; // the value to give back, empty = not changed here
static bool s_bQuiet;
static bool s_bQuietSent; // since the plugin loaded, players here got the 0

bool Quiet_Is(const char[] map)
{
	for (int i = 0; i < sizeof(s_QuietMaps); i++)
	{
		if (strncmp(map, s_QuietMaps[i], strlen(s_QuietMaps[i]), false) == 0)
		{
			return true;
		}
	}
	return false;
}

/** After the configs, which set the server's own values on every map. */
void Quiet_OnConfigsExecuted()
{
	char map[PLATFORM_MAX_PATH];
	GetCurrentMap(map, sizeof(map));
	if (Quiet_Is(map))
	{
		Quiet_On();
	}
}

void Quiet_On()
{
	char value[16], changed[256];
	s_bQuiet = true;
	s_bQuietSent = true;
	for (int i = 0; i < sizeof(s_QuietCvars); i++)
	{
		ConVar cvar = FindConVar(s_QuietCvars[i]);
		if (cvar == null)
		{
			Format(changed, sizeof(changed), "%s %s=not here", changed, s_QuietCvars[i]);
			continue;
		}
		cvar.GetString(value, sizeof(value));
		if (!StrEqual(value, "0"))
		{
			strcopy(s_sQuietWas[i], sizeof(s_sQuietWas[]), value);
			cvar.SetString("0");
		}
		cvar.GetString(value, sizeof(value));
		Format(changed, sizeof(changed), "%s %s=%s", changed, s_QuietCvars[i], value);
	}
	LogMessage("fewer effects on this map (#1453):%s", changed);
}

/** The map or the plugin ends. A value that somebody else changed meanwhile stays. */
void Quiet_Off()
{
	char value[16];
	s_bQuiet = false;
	for (int i = 0; i < sizeof(s_QuietCvars); i++)
	{
		ConVar cvar = s_sQuietWas[i][0] == '\0' ? null : FindConVar(s_QuietCvars[i]);
		if (cvar != null)
		{
			cvar.GetString(value, sizeof(value));
			if (StrEqual(value, "0"))
			{
				cvar.SetString(s_sQuietWas[i]);
			}
		}
		s_sQuietWas[i][0] = '\0';
	}
}

/** On such a map, does the player's game have the setting? Later, a player who came along gets the normal streaks back. */
void Quiet_ClientIn(int client)
{
	if (!s_bQuietSent || IsFakeClient(client))
	{
		return;
	}
	if (s_bQuiet)
	{
		QueryClientConVar(client, s_QuietCvars[0], OnQuery_Quiet);
		return;
	}
	ConVar tracers = FindConVar(s_QuietCvars[0]);
	char value[16];
	if (tracers != null)
	{
		tracers.GetString(value, sizeof(value));
		SendConVarValue(client, tracers, value);
	}
}

public void OnQuery_Quiet(QueryCookie cookie, int client, ConVarQueryResult result, const char[] cvarName, const char[] cvarValue)
{
	// The player's game sends this text: only a number is taken from it.
	LogMessage("fewer effects on this map (#1453): a player's game has %s %d (answer %d)", s_QuietCvars[0],
		result == ConVarQuery_Okay ? StringToInt(cvarValue) : -1, view_as<int>(result));
}
