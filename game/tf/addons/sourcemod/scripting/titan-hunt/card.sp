// titan-hunt: the hidden card in the world (how it looks: prop.sp), and a timer
// that looks who touches it. No trigger, no hook, nothing per frame.

#define HUNT_PROP_NAME "titan_hunt_card"
#define HUNT_TICK 0.1
#define HUNT_RESPAWN_SECONDS 2.0

static int s_Prop = INVALID_ENT_REFERENCE;
static int s_Glow = INVALID_ENT_REFERENCE;
static Handle s_Tick;
static bool s_ToldMode;
static bool s_Rising;
static float s_BobNext;
static float s_SpawnNext;

/** The website hides this card here. The same placement leaves it where it is. */
void Card_Set(int card, const char[] placement, const char[] name)
{
	if (placement[0] == '\0' || StrEqual(placement, g_DonePlacement))
	{
		return;
	}
	if (!StrEqual(placement, g_Placement))
	{
		Card_Remove();
		g_Card = card;
		strcopy(g_Placement, sizeof(g_Placement), placement);
		strcopy(g_CardName, sizeof(g_CardName), name);
	}
	if (g_Out)
	{
		Claim_SendPlaced(); // until the website knows
		return;
	}
	Card_Place();
}

static bool Card_ModeOk()
{
	char mode[64];
	if (Prop_ModeOk(mode, sizeof(mode)))
	{
		return true;
	}
	if (!s_ToldMode)
	{
		s_ToldMode = true;
		LogMessage("[hunt] No card on this map (mode \"%s\"): the website hides it on another server", mode);
	}
	return false;
}

/** Find a spot and put the card there. Without one the next answer of the website tries again. */
static void Card_Place()
{
	if (!Card_ModeOk())
	{
		return;
	}
	if (!Place_Learn())
	{
		return; // the next answer of the website finds it done
	}
	TitanSpotOptions opt;
	opt.Init();
	opt.side = TitanSpotSide_Any;
	float spots[1][3];
	TitanSpotSource sources[1];
	int found = TitanSpots_Find(spots, sources, opt);
	char line[512];
	TitanSpots_Summary("hunt", found, 1, sources, line, sizeof(line));
	LogMessage("%s", line);
	if (found < 1)
	{
		return;
	}
	g_Spot = spots[0];
	if (!Card_Spawn())
	{
		return;
	}
	g_Out = true;
	Clue_Read();
	LogMessage("[hunt] %s is out at %.0f %.0f %.0f (%s, %s, %s)", g_CardName, g_Spot[0], g_Spot[1], g_Spot[2], g_Side, g_Cover, g_Near);
	if (s_Tick == null)
	{
		s_Tick = CreateTimer(HUNT_TICK, Card_Tick, _, TIMER_REPEAT | TIMER_FLAG_NO_MAPCHANGE);
	}
	Claim_SendPlaced();
}

/** The prop and its glow over g_Spot. */
static bool Card_Spawn()
{
	s_SpawnNext = GetEngineTime() + HUNT_RESPAWN_SECONDS;
	PrecacheSound(HUNT_SOUND_FOUND, true);
	int prop = Prop_Make(g_Card, g_Spot, HUNT_PROP_NAME);
	if (prop == INVALID_ENT_REFERENCE)
	{
		return false;
	}
	s_Prop = prop;
	s_BobNext = 0.0;
	Prop_Remove(s_Glow);
	s_Glow = Prop_Glow(HUNT_PROP_NAME);
	return true;
}

public Action Card_Tick(Handle timer)
{
	if (!g_Out)
	{
		s_Tick = null;
		return Plugin_Stop;
	}
	float now = GetEngineTime();
	int prop = EntRefToEntIndex(s_Prop);
	if (prop == INVALID_ENT_REFERENCE)
	{
		// A new round clears the map: the card goes back to the same spot.
		if (now >= s_SpawnNext)
		{
			Card_Spawn();
		}
		return Plugin_Continue;
	}
	if (now >= s_BobNext)
	{
		s_BobNext = now + HUNT_BOB_SECONDS;
		s_Rising = !s_Rising;
		Prop_Bob(prop, g_Spot, s_Rising);
	}
	if (g_Confirmed)
	{
		Claim_Check(now);
	}
	return Plugin_Continue;
}

/** Taken or called back: off the map, and this placement stays off. */
void Card_Done()
{
	strcopy(g_DonePlacement, sizeof(g_DonePlacement), g_Placement);
	Card_Remove();
}

/** No card here. Its timer sees that and stops. */
void Card_Remove()
{
	Prop_Remove(s_Glow);
	Prop_Remove(s_Prop);
	g_Out = false;
	g_Card = 0;
	g_Placement[0] = '\0';
	g_CardName[0] = '\0';
	Claim_Reset();
}

/** The map takes its entities and the timer along. */
void Card_MapEnd()
{
	s_Prop = INVALID_ENT_REFERENCE;
	s_Glow = INVALID_ENT_REFERENCE;
	s_Tick = null;
	Place_Reset();
	s_ToldMode = false;
	Card_Remove();
}
