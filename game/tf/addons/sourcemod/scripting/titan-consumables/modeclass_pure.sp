// titan-consumables: which game modes give every player a class (#3740). Change Class is refused there.
// No game natives here: tests/test-titan-consumables-modes.sp tests it.

/**
 * Does the mode pick the class of its players? Gun Game by rank, Randomizer by chance, Class Wars one for
 * each team, TF2Ware for each minigame.
 *
 * @param id     The running mode of titan-modes ("gungame"), "" when it knows none or is not loaded.
 * @param type   `sm_servertype`. Asked with the map only when there is no id.
 * @param map    The map's name.
 */
bool ModeClass_Picks(const char[] id, const char[] type, const char[] map)
{
	if (id[0] != '\0')
	{
		return StrEqual(id, "gungame") || StrEqual(id, "randomizer") || StrEqual(id, "class-wars") || StrEqual(id, "tf2ware");
	}
	return StrContains(type, "Gun Game") != -1 || StrContains(type, "Randomizer") != -1 || StrContains(type, "Class Wars") != -1
		|| StrContains(map, "gg_", false) == 0 || StrContains(map, "tf2ware_", false) == 0;
}
