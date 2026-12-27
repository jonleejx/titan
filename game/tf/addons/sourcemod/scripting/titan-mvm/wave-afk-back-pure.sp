// titan-mvm: the seconds of a player who leaves in a wave and comes back in the same one (#3185).
// Without them only the time after the return counted, so 30 seconds without input at the end could
// make a wave count for nothing. Kept by SteamID64: the next player in the slot has none of it.
// Included by wave-afk.sp and by tests/test-titan-mvm-wave-back.sp, after wave-afk-pure.sp.

/** Keeps the seconds of the wave. `left`: SteamID64 -> { AFK, alive }. */
void WaveAway_Leaves(StringMap left, const char[] steamId, WaveAway player)
{
	int seconds[2];
	if (!left.GetArray(steamId, seconds, sizeof(seconds)))
	{
		seconds[0] = 0;
		seconds[1] = 0;
	}
	// What is still kept was not given back yet: they left again before that.
	seconds[0] += player.afk;
	seconds[1] += player.alive;
	left.SetArray(steamId, seconds, sizeof(seconds));
}

/** Gives the seconds back, once. False: there are none. */
bool WaveAway_ComesBack(StringMap left, const char[] steamId, WaveAway player)
{
	int seconds[2];
	if (!left.GetArray(steamId, seconds, sizeof(seconds)))
	{
		return false;
	}
	left.Remove(steamId);
	player.afk += seconds[0];
	player.alive += seconds[1];
	return true;
}
