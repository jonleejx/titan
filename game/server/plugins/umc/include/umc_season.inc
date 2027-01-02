// Christmas maps in the map vote (titantf/titan#6997).
//
// Outside the Christmas season (<titan/common/christmas>) the vote, the nominations and the random pick
// work with a map list without them. The file keeps its lines, and the admin menu and the sm_ map
// commands read the whole list, so staff can still pick one.
#if defined _umc_season_included
	#endinput
#endif
#define _umc_season_included

#include <titan/common/christmas>

static bool s_bChristmasDropped; // the lists in memory have no Christmas maps any more

/** Goes through all maps of all groups and returns how many are not for Christmas; `drop` deletes those that are. */
stock int UMC_WalkChristmas(Handle list, bool drop)
{
	char map[PLATFORM_MAX_PATH], display[PLATFORM_MAX_PATH];
	int others, next;
	KvRewind(list);
	if (!KvGotoFirstSubKey(list))
	{
		return 0;
	}
	do
	{
		if (!KvGotoFirstSubKey(list))
		{
			continue;
		}
		next = 1;
		while (next == 1)
		{
			KvGetSectionName(list, map, sizeof(map));
			KvGetString(list, "display", display, sizeof(display)); // the name of a Workshop map, listed by its number
			if (!Titan_IsChristmasMap(map) && !Titan_IsChristmasMap(display))
			{
				others++;
			}
			else if (drop)
			{
				next = KvDeleteThis(list); // 1: on the next map, -1: it was the last one, back on the group
				continue;
			}
			if (!KvGotoNextKey(list))
			{
				KvGoBack(list);
				next = -1;
			}
		}
	}
	while (KvGotoNextKey(list));
	KvRewind(list);
	return others;
}

/** Takes the Christmas maps out of one list. A list that would be empty stays as it is. */
stock void UMC_DropChristmasFrom(Handle list)
{
	if (list != INVALID_HANDLE && UMC_WalkChristmas(list, false) > 0)
	{
		UMC_WalkChristmas(list, true);
	}
}

/**
 * Takes the Christmas maps out of the lists while the season is off. `reload`: the lists were read anew.
 * Without it this costs nothing once they are out, so it is called before each use: a season that ends
 * while the map runs is over for its vote too.
 */
stock void UMC_DropChristmas(Handle list, Handle rotation, bool reload)
{
	if (reload)
	{
		s_bChristmasDropped = false;
	}
	if (s_bChristmasDropped || Titan_ChristmasAt(GetTime()))
	{
		return;
	}
	s_bChristmasDropped = true;
	UMC_DropChristmasFrom(list);
	UMC_DropChristmasFrom(rotation);
}
