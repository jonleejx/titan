// titan-hunt: a holder dies (#6859). The website ends their copies and says
// which cards lie here (`hunt.card.drop`); without its answer they keep them.
// Leaving, or a new team or class, in a fight is a death too. Outside one it is
// none, also where TF2 kills the player for it.

#define FALL_WATCH 0.5            // how often a holder's last place on the ground is noted

static float s_HurtAt[MAXPLAYERS + 1];
static float s_Stood[MAXPLAYERS + 1][3];
static bool s_HasStood[MAXPLAYERS + 1];

// A change of team or class on its way, or a death by the player's own hand that may be one.
static bool s_Pending[MAXPLAYERS + 1];
static bool s_PendingDead[MAXPLAYERS + 1];
static bool s_PendingAsked[MAXPLAYERS + 1];  // they asked for a team or class
static int s_PendingTeam[MAXPLAYERS + 1];
static TFClassType s_PendingClass[MAXPLAYERS + 1];
static float s_PendingAt[MAXPLAYERS + 1][3];

void Fall_Init()
{
	HookEvent("player_death", Event_FallDeath);
	HookEvent("player_hurt", Event_FallHurt);
	HookEvent("player_disconnect", Event_FallLeave, EventHookMode_Pre);
	static const char changes[][] = { "jointeam", "jointeam_nomenus", "autoteam", "spectate", "joinclass", "join_class" };
	for (int i = 0; i < sizeof(changes); i++)
	{
		AddCommandListener(Command_FallChange, changes[i]);
	}
	CreateTimer(FALL_WATCH, Timer_FallWatch, _, TIMER_REPEAT);
}

void Fall_ResetClient(int client)
{
	s_HurtAt[client] = 0.0;
	s_HasStood[client] = false;
	s_Pending[client] = false;
}

static bool Fall_IsHolder(int client)
{
	return client > 0 && Holders_Any() && IsClientInGame(client) && Holders_Has(client);
}

/** Where holders last stood: who falls into a pit leaves the cards at its edge. */
public Action Timer_FallWatch(Handle timer)
{
	if (!Holders_Any())
	{
		return Plugin_Continue;
	}
	for (int client = 1; client <= MaxClients; client++)
	{
		if (!Fall_IsHolder(client))
		{
			continue;
		}
		Place_Learn();
		if (IsPlayerAlive(client) && (GetEntityFlags(client) & FL_ONGROUND) && GetEntProp(client, Prop_Send, "m_nWaterLevel") < 2)
		{
			GetClientAbsOrigin(client, s_Stood[client]);
			s_HasStood[client] = true;
		}
	}
	return Plugin_Continue;
}

public void Event_FallHurt(Event event, const char[] name, bool dontBroadcast)
{
	if (!Holders_Any())
	{
		return;
	}
	int client = GetClientOfUserId(event.GetInt("userid"));
	int attacker = GetClientOfUserId(event.GetInt("attacker"));
	if (client > 0 && attacker > 0 && attacker != client && IsClientInGame(client) && IsClientInGame(attacker)
		&& GetClientTeam(client) != GetClientTeam(attacker))
	{
		s_HurtAt[client] = GetGameTime();
	}
}

public void Event_FallDeath(Event event, const char[] name, bool dontBroadcast)
{
	int client = GetClientOfUserId(event.GetInt("userid"));
	if (!Fall_IsHolder(client) || (event.GetInt("death_flags") & TF_DEATHFLAG_DEADRINGER))
	{
		return;
	}
	int attacker = GetClientOfUserId(event.GetInt("attacker"));
	// TF2 also gives the last enemy who hit them the kill when a change of team
	// kills a player: that one is settled as the change it is.
	bool asked = s_Pending[client] && s_PendingAsked[client];
	if (attacker > 0 && attacker != client && !asked)
	{
		s_Pending[client] = false;
		float at[3];
		GetClientAbsOrigin(client, at);
		Fall_Drop(client, at, "death");
		return;
	}
	// By their own hand or the world's: TF2 also does that to a player who
	// changes team or class. The next frame knows.
	Fall_Wait(client);
	s_PendingDead[client] = true;
}

public Action Command_FallChange(int client, const char[] command, int args)
{
	if (Fall_IsHolder(client) && IsPlayerAlive(client))
	{
		Fall_Wait(client);
		s_PendingAsked[client] = true;
	}
	return Plugin_Continue;
}

static void Fall_Wait(int client)
{
	if (s_Pending[client])
	{
		return;
	}
	s_Pending[client] = true;
	s_PendingDead[client] = false;
	s_PendingAsked[client] = false;
	s_PendingTeam[client] = GetClientTeam(client);
	s_PendingClass[client] = TF2_GetPlayerClass(client);
	GetClientAbsOrigin(client, s_PendingAt[client]);
	RequestFrame(Frame_FallChanged, GetClientUserId(client));
}

public void Frame_FallChanged(any userid)
{
	int client = GetClientOfUserId(userid);
	if (client > 0 && IsClientInGame(client))
	{
		Fall_Settle(client);
	}
}

/** What became of it: a death, a change in a fight, or nothing that counts. */
static void Fall_Settle(int client)
{
	if (!s_Pending[client])
	{
		return;
	}
	s_Pending[client] = false;
	bool team = GetClientTeam(client) != s_PendingTeam[client];
	bool changed = team || TF2_GetPlayerClass(client) != s_PendingClass[client]
		|| (s_PendingAsked[client] && s_PendingDead[client]);
	if (!changed)
	{
		if (s_PendingDead[client])
		{
			Fall_Drop(client, s_PendingAt[client], "death");
		}
		return;
	}
	if (Drop_InFight(GetGameTime(), s_HurtAt[client]))
	{
		Fall_Drop(client, s_PendingAt[client], team ? "team" : "class");
	}
}

public void Event_FallLeave(Event event, const char[] name, bool dontBroadcast)
{
	// This event, not OnClientDisconnect: that one also comes with a new map.
	int client = GetClientOfUserId(event.GetInt("userid"));
	char reason[64];
	event.GetString("reason", reason, sizeof(reason));
	if (!Fall_IsHolder(client) || StrContains(reason, "shutting down", false) != -1)
	{
		return;
	}
	Fall_Settle(client);
	if (IsPlayerAlive(client) && Drop_InFight(GetGameTime(), s_HurtAt[client]))
	{
		float here[3];
		GetClientAbsOrigin(client, here);
		Fall_Drop(client, here, "left");
	}
}

/** Ask the website to take the cards from the player; they lie here once it has. */
static void Fall_Drop(int client, const float at[3], const char[] why)
{
	s_HurtAt[client] = 0.0;
	char mode[64];
	if (!g_bApi || !Prop_ModeOk(mode, sizeof(mode)))
	{
		return;
	}
	char death[DROP_ID_LEN], map[PLATFORM_MAX_PATH], player[TITAN_CHAT_NAME_BYTES];
	FormatEx(death, sizeof(death), "%d-%d-%d", GetTime(), GetClientUserId(client), GetRandomInt(0, 99999));
	GetCurrentMap(map, sizeof(map));
	TitanChat_StyledName(client, player, sizeof(player));
	Ground_Remember(death, player, at, s_Stood[client], s_HasStood[client]);
	JSONObject payload = new JSONObject();
	payload.SetString("death", death);
	payload.SetString("map", map);
	payload.SetString("why", why);
	TitanAPI_EmitWithCallback(client, TITAN_EV_HUNT_CARD_DROP, payload, TITAN_EV_HUNT_CARD_DROP_FLAGS, Fall_OnAnswer);
	delete payload;
}

public void Fall_OnAnswer(TitanEventStatus status, const char[] eventId, const char[] code, JSONObject result, any data)
{
	if (status == TitanEvent_Retry)
	{
		return; // titan-api sends it again
	}
	if ((status != TitanEvent_Applied && status != TitanEvent_Duplicate) || result == null)
	{
		LogMessage("[hunt] A death was not taken down (%s): the player keeps the cards", code);
		return;
	}
	JSONArray cards = view_as<JSONArray>(result.Get("cards"));
	Ground_Put(cards);
	delete cards;
}
