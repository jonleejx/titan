// The Christmas season on the game servers (titantf/titan#6997): from 1 December 00:00 UTC up to,
// not including, 2 January 16:00 UTC, every year. These dates are only here. Every plugin that does
// something for Christmas asks Titan_ChristmasAt(), so it starts and ends by the clock, with no
// release and also while the API is down. The backend's `seasonal.active.christmas` has the same
// dates (packages/game-contract seasonal.ts), and what a player owns is never asked about here.
#if defined _titan_common_christmas_included
 #endinput
#endif
#define _titan_common_christmas_included

#include <titan/common/utc>

/** Unix time of a full hour in UTC (Howard Hinnant's public domain days-from-civil). */
stock int Titan_ChristmasTime(int year, int month, int day, int hour)
{
	int y = month <= 2 ? year - 1 : year;
	int era = y / 400;
	int yoe = y - era * 400;
	int doy = (153 * (month > 2 ? month - 3 : month + 9) + 2) / 5 + day - 1;
	int doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
	return (era * 146097 + doe - 719468) * 86400 + hour * 3600;
}

/** The season that runs at `now`, else the next one: on while from <= now < until. */
stock void Titan_ChristmasWindow(int now, int &from, int &until)
{
	int year, month, day, hour, minute, weekday;
	Titan_UtcParts(now, year, month, day, hour, minute, weekday);
	if (now < Titan_ChristmasTime(year, 1, 2, 16))
	{
		year--; // the season of last December still runs
	}
	from = Titan_ChristmasTime(year, 12, 1, 0);
	until = Titan_ChristmasTime(year + 1, 1, 2, 16);
}

stock bool Titan_ChristmasAt(int now)
{
	int from, until;
	Titan_ChristmasWindow(now, from, until);
	return now >= from && now < until;
}

/** "on, until 2 January 2027 16:00 UTC" or "off, next 1 December 2027 00:00 UTC to 2 January 2028 16:00 UTC". */
stock void Titan_ChristmasText(int now, char[] out, int maxlen)
{
	int from, until;
	char start[40], end[40];
	Titan_ChristmasWindow(now, from, until);
	Titan_FormatZoneDateTime(from, 0, "UTC", start, sizeof(start));
	Titan_FormatZoneDateTime(until, 0, "UTC", end, sizeof(end));
	if (now >= from)
	{
		Format(out, maxlen, "on, until %s", end);
		return;
	}
	Format(out, maxlen, "off, next %s to %s", start, end);
}

/** Parts of the names of maps made for Christmas. */
stock const char g_sTitanChristmasNames[][] =
{
	"xmas", "christmas", "smissmas", "krampus", "jinglejam", "_holiday"
};

/** TF2's own Smissmas maps (the start of the name). A map that only has snow is not one of them. */
stock const char g_sTitanChristmasMaps[][] =
{
	"cp_carrier", "cp_frostwatch", "cp_outpost", "ctf_doublecross_snowy", "ctf_snowfall_final", "ctf_turbine_winter",
	"koth_fjord", "pd_galleria", "pd_snowville_event", "pl_chilly", "pl_coal_event", "pl_frostcliff", "pl_permafrost",
	"pl_polar", "pl_wutville_event", "plr_matterhorn"
};

/**
 * A Christmas map, by its name: outside the season it is not in the rotation, the votes and the
 * nominations. It stays on the server, and staff can still change to it.
 */
stock bool Titan_IsChristmasMap(const char[] map)
{
	for (int i = 0; i < sizeof(g_sTitanChristmasNames); i++)
	{
		if (StrContains(map, g_sTitanChristmasNames[i], false) != -1)
		{
			return true;
		}
	}
	int start = strncmp(map, "workshop/", 9, false) == 0 ? 9 : 0;
	for (int i = 0; i < sizeof(g_sTitanChristmasMaps); i++)
	{
		if (strncmp(map[start], g_sTitanChristmasMaps[i], strlen(g_sTitanChristmasMaps[i]), false) == 0)
		{
			return true;
		}
	}
	return false;
}
