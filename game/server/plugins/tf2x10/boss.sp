// What three weapons do in a fight against a Freak Fortress boss, as the players asked for it (titantf/titan#6298):
//
// - a hit with a sniper rifle shows the boss's outline to everybody for two seconds. The Machina, the Shooting Star, the
//   Sydney Sleeper and the Hitman's Heatmaker have their own values in the weapon list and give none.
// - the Disciplinary Action gives crits while it is in the hand and one second longer, enough for one rocket.
// - a backstab with the Conniver's Kunai gives 200 health, up to 500 over the Spy's own, and that goes down 99% slower.
//
// tf2x10.sp includes this file and calls Boss_MapStart, Boss_Reset, Boss_OnHurt (event player_hurt) and Boss_Run.

#define OUTLINE_TIME 2.0
#define WHIP         447 // Disciplinary Action
#define WHIP_CRITS   1.0
#define WHIP_AGAIN   0.25 // the crits are renewed this often
#define KUNAI        356 // Conniver's Kunai
#define KUNAI_HEAL   200
#define KUNAI_MOST   500 // over the Spy's own health
#define KUNAI_DECAY  0.01 // how much of the game's own loss stays
#define KUNAI_LOSS   5 // the game never takes more than this in one step; another plugin or a respawn does

static float g_fWhip[MAXPLAYERS + 1]; // when the crits are renewed
static float g_fKunai[MAXPLAYERS + 1]; // the health a backstab gave, with its fraction; 0: none to keep
static bool g_bSeen[3]; // the log has its line of this map: outline, crits, health

void Boss_MapStart()
{
	g_bSeen[0] = g_bSeen[1] = g_bSeen[2] = false;
}

void Boss_Reset(int client)
{
	g_fWhip[client] = 0.0;
	g_fKunai[client] = 0.0;
}

/** Somebody lost health: the event comes after the damage is done. */
public void Boss_OnHurt(Event event, const char[] name, bool dontBroadcast)
{
	int client = GetClientOfUserId(event.GetInt("userid"));
	if (!cvarEnabled.BoolValue || client == 0)
	{
		return;
	}
	float left = float(event.GetInt("health"));
	if (g_fKunai[client] > left)
	{
		g_fKunai[client] = left; // damage is no decay
	}

	#if defined _FF2_included
	int attacker = GetClientOfUserId(event.GetInt("attacker"));
	if (attacker == 0 || attacker == client || !IsPlayerAlive(attacker) || event.GetInt("damageamount") < 1 ||
		!IsFF2Running() || FF2_GetBossIndex(client) == -1 || ShouldDisableWeapons(attacker))
	{
		return;
	}
	int weapon = GetEntPropEnt(attacker, Prop_Send, "m_hActiveWeapon");
	if (!IsValidEntity(weapon))
	{
		return;
	}
	int index = GetEntProp(weapon, Prop_Send, "m_iItemDefinitionIndex");
	int custom = event.GetInt("custom");
	if (custom == TF_CUSTOM_BACKSTAB)
	{
		if (index == KUNAI)
		{
			Boss_Heal(attacker);
		}
	}
	else if ((custom == 0 || custom == TF_CUSTOM_HEADSHOT) && Boss_Outlines(weapon, index))
	{
		// Never shorter than the outline that Freak Fortress gives already.
		if (FF2_GetClientGlow(client) < OUTLINE_TIME)
		{
			FF2_SetClientGlow(client, 0.0, OUTLINE_TIME);
		}
		Boss_Log(0, "a sniper rifle's hit outlines the boss");
	}
	#endif
}

/** Every step of a living player or robot. */
void Boss_Run(int client)
{
	if (!cvarEnabled.BoolValue || !IsPlayerAlive(client))
	{
		g_fKunai[client] = 0.0;
		return;
	}
	if (g_fKunai[client] > 0.0)
	{
		Boss_Keep(client);
	}

	float now = GetGameTime();
	if (now < g_fWhip[client])
	{
		return;
	}
	int weapon = GetEntPropEnt(client, Prop_Send, "m_hActiveWeapon");
	if (!IsValidEntity(weapon) || GetEntProp(weapon, Prop_Send, "m_iItemDefinitionIndex") != WHIP || !IsFF2Running() ||
		ShouldDisableWeapons(client))
	{
		return;
	}
	g_fWhip[client] = now + WHIP_AGAIN;
	TF2_AddCondition(client, TFCond_CritOnDamage, WHIP_CRITS);
	Boss_Log(1, "the Disciplinary Action gives crits");
}

/** The stock rifle, its copies and the AWPer Hand: all rifles without values of their own that work another way. */
static bool Boss_Outlines(int weapon, int index)
{
	char classname[32];
	return GetEntityClassname(weapon, classname, sizeof(classname)) && StrEqual(classname, "tf_weapon_sniperrifle") &&
		index != 230 && index != 526 && index != 752 && index != 30665;
}

static void Boss_Heal(int client)
{
	int health = GetClientHealth(client);
	int most = Boss_MaxHealth(client) + KUNAI_MOST;
	if (health < most)
	{
		health = health + KUNAI_HEAL < most ? health + KUNAI_HEAL : most;
		SetEntityHealth(client, health);
	}
	g_fKunai[client] = float(health);
	Boss_Log(2, "a backstab with the Kunai gives health");
}

/** The game has taken some of the health over the Spy's own: gives back 99% of it. */
static void Boss_Keep(int client)
{
	int health = GetClientHealth(client);
	if (health <= Boss_MaxHealth(client))
	{
		g_fKunai[client] = 0.0;
		return;
	}
	int lost = RoundToCeil(g_fKunai[client]) - health;
	if (lost > KUNAI_LOSS)
	{
		g_fKunai[client] = float(health);
	}
	else if (lost > 0)
	{
		g_fKunai[client] -= lost * KUNAI_DECAY;
		SetEntityHealth(client, RoundToCeil(g_fKunai[client]));
	}
}

/** With everything that the player's weapons add or take. */
static int Boss_MaxHealth(int client)
{
	return GetEntProp(GetPlayerResourceEntity(), Prop_Send, "m_iMaxHealth", _, client);
}

static void Boss_Log(int line, const char[] text)
{
	if (!g_bSeen[line])
	{
		g_bSeen[line] = true;
		LogMessage("Boss: %s (titantf/titan#6298)", text);
	}
}
