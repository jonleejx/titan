// The decisions of demos.sp (#259): when a recording ends, and the name of its file.
#include <titan/common/utc>

#define DEMOS_LONG 3600       // seconds: from here the next round or wave end starts a new file
#define DEMOS_TOO_LONG 10800  // no round ended for so long: a new file now
#define DEMOS_EMPTY 60        // seconds without a player
#define DEMOS_PART_LEN 48     // most characters of the server and of the map in a file name

/** Nobody is on any more, or the file is long enough. */
bool Demos_IsOver(int recorded, int empty, bool roundEnd)
{
	return empty >= DEMOS_EMPTY || recorded >= (roundEnd ? DEMOS_LONG : DEMOS_TOO_LONG);
}

/** The host's uploader wrote its sign of life (`alive`, -1 for never) in the last 15 minutes. */
bool Demos_UploaderRuns(int alive, int now)
{
	return alive > 0 && now - alive < 900;
}

/**
 * "20270101-120000_turbine-x1000_mvm_decoy": start in UTC, server, map.
 * demo-upload.py reads the start and the map from it. All small letters: the
 * engine writes them so on Linux, whatever it was asked for.
 */
void Demos_FileName(int start, const char[] server, const char[] map, char[] name, int maxlen)
{
	int year, month, day, hour, minute, weekday;
	Titan_UtcParts(start, year, month, day, hour, minute, weekday);
	char cleanServer[DEMOS_PART_LEN + 1], cleanMap[DEMOS_PART_LEN + 1];
	Demos_Clean(server, false, cleanServer, sizeof(cleanServer));
	Demos_Clean(map, true, cleanMap, sizeof(cleanMap));
	FormatEx(name, maxlen, "%04d%02d%02d-%02d%02d%02d_%s_%s", year, month, day, hour, minute, start % 60, cleanServer, cleanMap);
}

/** Small letters, digits and "-", on request "_"; anything else becomes one "-". Never empty. */
static void Demos_Clean(const char[] text, bool underscore, char[] out, int maxlen)
{
	int used;
	for (int i = 0; text[i] != '\0' && used < maxlen - 1; i++)
	{
		int c = text[i];
		if (c >= 'A' && c <= 'Z')
		{
			c += 'a' - 'A';
		}
		if ((c >= 'a' && c <= 'z') || (c >= '0' && c <= '9') || (underscore && c == '_'))
		{
			out[used++] = c;
		}
		else if (used > 0 && out[used - 1] != '-')
		{
			out[used++] = '-';
		}
	}
	if (used > 0 && out[used - 1] == '-')
	{
		used--;
	}
	out[used] = '\0';
	if (used == 0)
	{
		strcopy(out, maxlen, "none");
	}
}
