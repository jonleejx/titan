// titan-server: which sound a map's sound entity gets, for mapsounds.sp (titantf/titan#5370, titantf/titan#5371), tested by
// tests/test-titan-server-mapsounds.sp.

/** Map, a sound that it names and nobody has, and the game's own one that plays instead. */
static const char MAPSOUNDS_LIST[][][] =
{
	{ "slender_badlands_survive_v3", "windgrinbot/panic1.mp3", "vo/halloween_boss/knight_laugh01.mp3" },
	{ "slender_egyptmansion_a3", "slender/zombi_ambience10.wav", "music/hl2_song29.mp3" },
};

/** True for a sound that this map names and nobody has; `other` is the one it gets. */
bool MapSounds_Find(const char[] map, const char[] sound, char[] other, int maxlen)
{
	for (int i = 0; i < sizeof(MAPSOUNDS_LIST); i++)
	{
		if (StrEqual(map, MAPSOUNDS_LIST[i][0], false) && StrEqual(sound, MAPSOUNDS_LIST[i][1], false))
		{
			strcopy(other, maxlen, MAPSOUNDS_LIST[i][2]);
			return true;
		}
	}
	return false;
}

/**
 * True for a voice line as a wav. Older maps name the lines so; the game has almost all of them as mp3 only.
 * `mp3` is the same line with that ending.
 */
bool MapSounds_Voice(const char[] sound, char[] mp3, int maxlen)
{
	int dot = strlen(sound) - 4;
	if (dot < 4 || strncmp(sound, "vo/", 3, false) != 0 || !StrEqual(sound[dot], ".wav", false) || strlen(sound) >= maxlen)
	{
		return false;
	}
	strcopy(mp3, maxlen, sound);
	strcopy(mp3[dot], maxlen - dot, ".mp3");
	return true;
}
