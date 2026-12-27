// titan-dodgeball: who counts for the skill rating. No game state, so
// tests/test-titan-dodgeball.sp runs it inside SourceMod.

/** Below this many players in the round no kill changes the skill rating (the server refuses it too). */
#define DB_MIN_PLAYERS 4

/**
 * Players in the round: humans on RED (2) or BLU (3), dead or alive. Somebody
 * who watches, was moved to the spectators for being AFK or hasn't picked a
 * team yet doesn't play (#3248).
 */
int Db_CountPlayers(const bool[] human, const int[] team, int slots)
{
	int count = 0;
	for (int i = 0; i < slots; i++)
	{
		if (human[i] && (team[i] == 2 || team[i] == 3))
		{
			count++;
		}
	}
	return count;
}

/** Do kills change the skill rating in a round with this many players? */
bool Db_IsRated(int players)
{
	return players >= DB_MIN_PLAYERS;
}
