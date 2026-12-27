// What a map's name says of its game mode: the prefix it STARTS with. "bowl_"
// anywhere in the name also finds cp_dustbowl_infinity, which is no bowling map
// (the API's rule: challenges-contracts/round-side.ts).
#if defined _titan_common_mapname_included
 #endinput
#endif
#define _titan_common_mapname_included

/** Does `map` start with `prefix` (any case)? A Workshop map counts without its folder. */
stock bool Titan_MapNameStarts(const char[] map, const char[] prefix)
{
	int slash = FindCharInString(map, '/', true);
	return strncmp(map[slash + 1], prefix, strlen(prefix), false) == 0;
}

/** Does the name of the running map start with `prefix`? */
stock bool Titan_MapStarts(const char[] prefix)
{
	char map[PLATFORM_MAX_PATH];
	GetCurrentMap(map, sizeof(map));
	return Titan_MapNameStarts(map, prefix);
}
