// titan-consumables: the Trivia Blitz on the HUD (trivia.sp). Its place is TITAN_HUD_TOP_Y, where other
// texts stay for a whole fight: a Legend, and the lines of Infection, Spy operations and tanks. Two texts
// at one place cannot be read (#6912), so a player who has one of those gets the question and its answer
// under it, at TITAN_HUD_NEWS_Y.
//
// Every centred text of any plugin or map is a "HudMsg", which is looked at only while a question is on.

static Handle s_hTriviaHud;
static UserMsg s_iTriviaMsg = INVALID_MESSAGE_ID;
static bool s_bTriviaLooks;                    // a question is on: "HudMsg" is looked at
static bool s_bTriviaOurs;                     // the text that goes out now is our own
static float s_fTriviaTaken[MAXPLAYERS + 1];   // GetGameTime() until which another text is at the top

void TriviaHud_Init()
{
	s_hTriviaHud = CreateHudSynchronizer();
	s_iTriviaMsg = GetUserMessageId("HudMsg");
}

/** A question starts: from now on see who has another text at its place. */
void TriviaHud_Start()
{
	for (int client = 1; client <= MaxClients; client++)
	{
		s_fTriviaTaken[client] = 0.0;
	}
	if (!s_bTriviaLooks && s_iTriviaMsg != INVALID_MESSAGE_ID)
	{
		s_bTriviaLooks = true;
		HookUserMessage(s_iTriviaMsg, Message_TriviaHud);
	}
}

/** The question is over: other texts are no longer looked at. */
void TriviaHud_Stop()
{
	if (s_bTriviaLooks)
	{
		s_bTriviaLooks = false;
		UnhookUserMessage(s_iTriviaMsg, Message_TriviaHud);
	}
}

void TriviaHud_Question(int left, const char[] question)
{
	char text[256];
	FormatEx(text, sizeof(text), "Trivia Blitz: %d s\n%s", left, question);
	TriviaHud_Draw(text, 1.3, { 255, 210, 74, 255 }, 0.1);
}

/** The answer for a few seconds, in place of the question. */
void TriviaHud_Answer(const char[] answer)
{
	char text[256];
	FormatEx(text, sizeof(text), "Trivia Blitz\nThe answer: %s", answer);
	TriviaHud_Draw(text, 5.0, { 255, 255, 255, 255 }, 0.5);
}

static void TriviaHud_Draw(const char[] text, float hold, const int color[4], float fadeOut)
{
	float now = GetGameTime();
	s_bTriviaOurs = true;
	for (int client = 1; client <= MaxClients; client++)
	{
		if (Cons_IsHuman(client))
		{
			SetHudTextParams(-1.0, Trivia_HudY(s_fTriviaTaken[client], now), hold, color[0], color[1], color[2], color[3],
				0, 0.0, 0.0, fadeOut);
			ShowSyncHudText(client, s_hTriviaHud, "%s", text);
		}
	}
	s_bTriviaOurs = false;
}

/** Any text on a HUD: remember for whom the place of the question is taken, and until when. */
public Action Message_TriviaHud(UserMsg id, BfRead msg, const int[] players, int count, bool reliable, bool init)
{
	if (s_bTriviaOurs)
	{
		return Plugin_Continue;
	}
	msg.ReadByte(); // channel
	float x = msg.ReadFloat();
	float y = msg.ReadFloat();
	if (!Trivia_HudCovers(x, y))
	{
		return Plugin_Continue;
	}
	for (int i = 0; i < 9; i++) // two colours and the effect
	{
		msg.ReadByte();
	}
	float shows = msg.ReadFloat(); // fades in
	shows += msg.ReadFloat();      // and out
	shows += msg.ReadFloat();      // and stays
	msg.ReadFloat();
	char text[8];
	msg.ReadString(text, sizeof(text));
	if (text[0] == '\0')
	{
		return Plugin_Continue; // takes a text away
	}
	float taken = GetGameTime() + shows + TRIVIA_HUD_SLACK;
	for (int i = 0; i < count; i++)
	{
		if (taken > s_fTriviaTaken[players[i]])
		{
			s_fTriviaTaken[players[i]] = taken;
		}
	}
	return Plugin_Continue;
}
