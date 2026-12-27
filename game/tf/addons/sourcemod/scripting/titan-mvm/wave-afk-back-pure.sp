// titan-mvm: the seconds and classes of a player who leaves in a wave and comes back in the same one (#3185).
// Without them only the time after the return counted, so 30 seconds without input at the end could
// make a wave count for nothing, and so could having no class after it (#3179). Kept by SteamID64:
// the next player in the slot has none of it.
// Included by wave-afk.sp and by tests/test-titan-mvm-wave-back.sp, after wave-afk-pure.sp.

/** Keeps the seconds and classes (a bit each) of the wave. `left`: SteamID64 -> { AFK, alive, classes }. */
void WaveAway_Leaves(StringMap left, const char[] steamId, WaveAway player, int classes)
{
	int wave[3];
	if (!left.GetArray(steamId, wave, sizeof(wave)))
	{
		wave[0] = 0;
		wave[1] = 0;
		wave[2] = 0;
	}
	// What is still kept was not given back yet: they left again before that.
	wave[0] += player.afk;
	wave[1] += player.alive;
	wave[2] |= classes;
	left.SetArray(steamId, wave, sizeof(wave));
}

/** Gives them back, once: `classes` has the ones from before too. False: there are none. */
bool WaveAway_ComesBack(StringMap left, const char[] steamId, WaveAway player, int &classes)
{
	int wave[3];
	if (!left.GetArray(steamId, wave, sizeof(wave)))
	{
		return false;
	}
	left.Remove(steamId);
	player.afk += wave[0];
	player.alive += wave[1];
	classes |= wave[2];
	return true;
}
