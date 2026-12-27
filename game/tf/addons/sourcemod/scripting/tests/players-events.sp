// The detail pages of !events (titan-players/events_data.sp). Part of test-titan-players.sp (run by players-pages.sp).

#include "../titan-players/events_data.sp"

void Events_RunTests()
{
	Tests_Run("events: every entry has all its texts", Test_EventTexts);
	Tests_Run("events: the Christmas page has the dates of today's weather", Test_EventChristmas);
}

void Test_EventTexts()
{
	AssertEq("when", sizeof(g_sEventDetailWhen), sizeof(g_sEventDetailKeys));
	AssertEq("type", sizeof(g_sEventDetailType), sizeof(g_sEventDetailKeys));
	AssertEq("description", sizeof(g_sEventDetailDescription), sizeof(g_sEventDetailKeys));
	AssertEq("changes", sizeof(g_sEventDetailChanges), sizeof(g_sEventDetailKeys));
	for (int i = 0; i < sizeof(g_sEventDetailKeys); i++)
	{
		AssertTrue(g_sEventDetailKeys[i], g_sEventDetailWhen[i][0] != '\0' && g_sEventDetailType[i][0] != '\0'
			&& g_sEventDetailDescription[i][0] != '\0' && g_sEventDetailChanges[i][0] != '\0');
	}
}

void Test_EventChristmas()
{
	int at = -1;
	for (int i = 0; i < sizeof(g_sEventDetailKeys); i++)
	{
		if (StrEqual(g_sEventDetailKeys[i], "Christmas"))
		{
			at = i;
		}
	}
	AssertTrue("listed", at != -1);
	if (at == -1)
	{
		return;
	}
	AssertStrEq("the season", g_sEventDetailWhen[at], "25 Nov - 5 Jan");
	// The fog is there all season; the snowy nights are Christmas week (titan-seasonal Theme_WeekWindow).
	AssertTrue("fog, no dates of its own", StrContains(g_sEventDetailChanges[at], "- Winter Fog\n") != -1);
	AssertTrue("snowy nights", StrContains(g_sEventDetailChanges[at], "- Snowy Nights (24 - 31 Dec)") != -1);
	AssertTrue("the old dates are gone", StrContains(g_sEventDetailChanges[at], "10 Dec") == -1);
}
