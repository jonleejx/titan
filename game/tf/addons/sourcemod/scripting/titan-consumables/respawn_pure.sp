// titan-consumables: the items that respawn a player, and the mode where a respawn
// changes their side (#3734). No game natives here: tests/test-titan-consumables-respawn.sp tests it.

/** Every item that ends in TF2_RespawnPlayer: reanimate.sp, player.sp, classswap.sp and nextdeath.sp. */
bool Respawn_Is(const char[] fn)
{
	return StrEqual(fn, "Item_Reanimate") || StrEqual(fn, "Item_SpaceWarp") || StrEqual(fn, "Item_ChangeClass")
		|| StrEqual(fn, "Item_RiseFromTheDead");
}

/** Super Zombie Fortress sends every survivor who spawns in a running round to the zombies. */
bool Respawn_ChangesSide(const char[] serverType, const char[] fn)
{
	return StrContains(serverType, "Super Zombie Fortress") != -1 && Respawn_Is(fn);
}
