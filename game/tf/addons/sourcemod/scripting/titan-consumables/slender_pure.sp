// titan-consumables: which items a player's state in a Slender Fortress round stops
// (#2742, #2743, #2744), and when an item has set the next round. No game natives here: tests/test-titan-consumables-slender.sp tests it.

/** The boss profile of Slender Fortress that Item_DrTrager brings in the next round. */
#define TRAGER_PROFILE "drtrager"

/** What the item is for these rules. */
enum SlenderItem
{
	SlenderItem_Other,      // works for everybody, or has its own rules
	SlenderItem_Place,      // works where its user stands: the area items and Glowing Dust
	SlenderItem_Warp,       // Space Warp: respawns its user
	SlenderItem_Reanimator  // respawns a dead player
};

enum SlenderStop
{
	SlenderStop_None,
	SlenderStop_Ghost,      // out of the round, but flies about in it
	SlenderStop_Proxy,      // a respawn ends the role
	SlenderStop_Escaped,    // a respawn puts them back at the escape point
	SlenderStop_Caught      // a respawn only puts them in the waiting area
};

/**
 * Is `value` what the item puts in its setting of the mode: a Special Round (`special`) or Dr. Trager?
 * The mode puts something else there when it takes the setting at the start of the next round.
 */
bool Slender_NextRoundSet(bool special, const char[] value)
{
	return special ? StringToInt(value) == 1 : StrEqual(value, TRAGER_PROFILE, false);
}

SlenderStop Slender_Stops(SlenderItem item, bool ghost, bool proxy, bool escaped)
{
	if (item == SlenderItem_Reanimator)
	{
		return SlenderStop_Caught;
	}
	if (ghost && item != SlenderItem_Other)
	{
		return SlenderStop_Ghost;
	}
	if (item != SlenderItem_Warp)
	{
		return SlenderStop_None;
	}
	return proxy ? SlenderStop_Proxy : (escaped ? SlenderStop_Escaped : SlenderStop_None);
}
