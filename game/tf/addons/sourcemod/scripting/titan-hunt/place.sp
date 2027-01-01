// titan-hunt: where players can walk, and a place for the cards of a player
// who died (#6859): where they fell, else the nearest spot players can reach.

#define PLACE_NEAR 128.0          // the floor next to where they died
#define PLACE_FAR 1200.0          // out of a pit, off a roof
#define PLACE_TRIES 32            // spots of the whole map, when nothing near will do
#define PLACE_STEP 60.0           // a card next to another is at most this much higher or lower
#define PLACE_FALL 4096.0         // under a player who died in the air
#define PLACE_WATER 40.0          // water over this is too deep to see a card in

static bool s_Walked;             // the spot finder knows this map

/** The map started, or it ended. */
void Place_Reset()
{
	s_Walked = false;
}

/**
 * Learn where players can walk, once a map: it takes seconds, in small steps.
 * False the first time, when it only starts.
 */
bool Place_Learn()
{
	if (s_Walked)
	{
		return true;
	}
	s_Walked = true;
	TitanSpots_OnMapStart();
	TitanSpots_SnapOnMapStart();
	return false;
}

/** A floor point near `from` where a player can stand and that they can reach. */
static bool Place_Try(const float from[3], float radius, float spot[3])
{
	float at[3];
	char reason[64];
	at = from;
	at[2] -= PLACE_FALL;
	TR_TraceRayFilter(from, at, MASK_PLAYERSOLID, RayType_EndPoint, TitanSpots_TraceWorld);
	at = from;
	if (TR_DidHit() && !TR_StartSolid())
	{
		TR_GetEndPosition(at);
	}
	if (!TitanSpots_Snap(at, radius, spot, reason, sizeof(reason)))
	{
		return false;
	}
	at = spot;
	if (!TitanSpots_Ground(at, spot) || !TitanSpots_PointOk(spot, "hunt-drop", reason, sizeof(reason), false))
	{
		return false;
	}
	at = spot;
	at[2] += PLACE_WATER;
	return (TR_GetPointContents(at) & MASK_WATER) == 0;
}

/** The nearest of some good spots of the whole map. */
static bool Place_Nearest(const float from[3], float spot[3])
{
	TitanSpotOptions opt;
	opt.Init();
	opt.count = PLACE_TRIES;
	opt.minSpacing = 256.0;
	opt.playerClear = 0.0;
	opt.objectiveClear = 0.0;
	opt.side = TitanSpotSide_Any;
	opt.maxTries = PLACE_TRIES * 2;
	opt.remember = false;
	float spots[PLACE_TRIES][3];
	TitanSpotSource sources[PLACE_TRIES];
	int found = TitanSpots_Find(spots, sources, opt);
	float best = -1.0;
	for (int i = 0; i < found; i++)
	{
		float away = GetVectorDistance(from, spots[i]);
		if (best < 0.0 || away < best)
		{
			best = away;
			spot = spots[i];
		}
	}
	return found > 0;
}

/**
 * The place for the first card of a player who died at `died`. `stood` is where
 * they last stood on the ground, for those who fell. Always gives one.
 */
void Place_First(const float died[3], const float stood[3], bool hasStood, float spot[3])
{
	if (Place_Try(died, PLACE_NEAR, spot)
		|| (hasStood && Place_Try(stood, PLACE_NEAR, spot))
		|| Place_Try(died, PLACE_FAR, spot)
		|| Place_Nearest(died, spot))
	{
		return;
	}
	LogMessage("[hunt] No good spot near %.0f %.0f %.0f: the cards lie right there", died[0], died[1], died[2]);
	if (hasStood)
	{
		spot = stood;
	}
	else
	{
		spot = died;
	}
}

/** Nothing of the map between the two places, at the height of a card. */
static bool Place_Open(const float a[3], const float b[3])
{
	float from[3], to[3];
	from = a;
	to = b;
	from[2] += 40.0;
	to[2] += 40.0;
	TR_TraceRayFilter(from, to, MASK_PLAYERSOLID, RayType_EndPoint, TitanSpots_TraceWorld);
	return !TR_DidHit();
}

/** Another place around `first`; `step` goes on from card to card. Right by it when there is no room left. */
void Place_Next(const float first[3], int &step, float spot[3])
{
	float turn[2], at[3];
	char reason[64];
	while (Drop_Around(step, turn))
	{
		step++;
		at = first;
		at[0] += turn[0];
		at[1] += turn[1];
		if (TitanSpots_Ground(at, spot) && FloatAbs(spot[2] - first[2]) <= PLACE_STEP && Place_Open(first, spot)
			&& TitanSpots_PointOk(spot, "hunt-drop", reason, sizeof(reason), false))
		{
			return;
		}
	}
	step++;
	spot = first;
	spot[0] += turn[0];
	spot[1] += turn[1];
}
