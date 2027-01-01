// titan-hunt: the rules of a card that drops (#6859) which need no game, tested
// by tests/test-titan-hunt.sp.

#define DROP_FIGHT_SECONDS 10.0   // so long after damage by an enemy a player is in a fight
#define DROP_BLINK_SECONDS 15.0   // the last seconds on the ground
#define DROP_RING 80.0            // between the first card and the eight around it
#define DROP_PLACES 24            // places to try around it: three rings of eight
#define DROP_TIGHT 32.0           // from the first card, where there is no room at all
#define DROP_ID_LEN 32
#define DROP_KEPT 18              // drops that are over: two deaths with nine cards

static char s_Over[DROP_KEPT][DROP_ID_LEN];
static int s_OverNext;

/** Was this player hit by an enemy just now? `hurtAt` is 0.0 for never. */
bool Drop_InFight(float now, float hurtAt)
{
	return hurtAt > 0.0 && now - hurtAt <= DROP_FIGHT_SECONDS;
}

/** What the card shows over it: "1:05". Never below zero. */
void Drop_Clock(int left, char[] text, int maxlen)
{
	if (left < 0)
	{
		left = 0;
	}
	FormatEx(text, maxlen, "%d:%02d", left / 60, left % 60);
}

/** "2 minutes", "90 seconds". */
void Drop_Words(int seconds, char[] text, int maxlen)
{
	if (seconds % 60 != 0)
	{
		FormatEx(text, maxlen, "%d seconds", seconds);
		return;
	}
	FormatEx(text, maxlen, seconds == 60 ? "%d minute" : "%d minutes", seconds / 60);
}

/** Is the card to be seen now? In its last seconds it goes off and on, twice a second. */
bool Drop_Lit(float left)
{
	return left > DROP_BLINK_SECONDS || RoundToFloor(left * 4.0) % 2 == 0;
}

/**
 * Where to try the next card around the first: eight places on a ring, then
 * eight on each of two wider ones, every other one turned so that they lie in
 * between. After those it is false, with a place right by the first card,
 * another one for each step.
 */
bool Drop_Around(int step, float out[2])
{
	bool room = step < DROP_PLACES;
	int ring = step / 8;
	float reach = room ? DROP_RING * float(ring + 1) : DROP_TIGHT;
	float turn = DegToRad(float(step % 8) * 45.0 + (room && ring % 2 == 1 ? 22.5 : 0.0));
	out[0] = Cosine(turn) * reach;
	out[1] = Sine(turn) * reach;
	return room;
}

/** This drop is over: an older answer of the website must not bring it back. */
void Drop_SetOver(const char[] id)
{
	strcopy(s_Over[s_OverNext], DROP_ID_LEN, id);
	s_OverNext = (s_OverNext + 1) % DROP_KEPT;
}

bool Drop_IsOver(const char[] id)
{
	for (int i = 0; i < DROP_KEPT; i++)
	{
		if (id[0] != '\0' && StrEqual(s_Over[i], id))
		{
			return true;
		}
	}
	return false;
}
