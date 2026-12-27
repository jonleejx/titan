// Kill types of a LawCompiledFilter (law/filter.inc) for Law_CompiledMatches
// (law/match.inc). TF2 has three kinds of headshot kill; a rule that names the
// plain one means every headshot (titantf/titan#3234). Part of the frozen law
// interface, included by <titan/law>.
#if defined _titan_law_killtype_included
 #endinput
#endif
#define _titan_law_killtype_included

// TF2's player_death customkill values (tf2.inc's TF_CUSTOM_*).
#define LAW_KILL_HEADSHOT 1
#define LAW_KILL_HEADSHOT_THROUGH 14 // the Machina, through a player
#define LAW_KILL_HEADSHOT_DECAP 51   // it takes the head off (Bazaar Bargain)

/** The plain type of a kill: 1 for every headshot, else the type itself. */
stock int Law_PlainKillType(int type)
{
	return type == LAW_KILL_HEADSHOT_THROUGH || type == LAW_KILL_HEADSHOT_DECAP ? LAW_KILL_HEADSHOT : type;
}

/** Does a kill of this type fit the filter's kill types, by its own type or its plain one? */
stock bool Law_KillTypeMatches(LawIdSet set, int type)
{
	int plain = Law_PlainKillType(type);
	for (int i = 0; i < set.noneCount; i++)
	{
		if (set.none[i] == type || set.none[i] == plain)
		{
			return false;
		}
	}
	for (int i = 0; i < set.anyCount; i++)
	{
		if (set.any[i] == type || set.any[i] == plain)
		{
			return true;
		}
	}
	return set.anyCount == 0;
}
