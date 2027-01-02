// The people in !credits (#6998): every name has pages, every page fits the
// screen, and the credit of the mod names who balances Freak Fortress.
// Part of test-titan-players.sp.

#include "../titan-players/credits_data.sp"
#include "../titan-players/credits_pure.sp"

/** Bytes of the title's second line and the keys Back, Next and Exit. */
#define CREDITS_FRAME 60

void Credits_RunTests()
{
	Tests_Run("credits: names", Test_CreditNames);
	Tests_Run("credits: pages", Test_CreditPages);
	Tests_Run("credits: the mod in Freak Fortress", Test_CreditMod);
}

void Test_CreditNames()
{
	AssertEq("as many areas as names", sizeof(g_sCreditAreas), sizeof(g_sCreditNames));
	int pages = 0;
	for (int i = 0; i < sizeof(g_sCreditNames); i++)
	{
		int length = strlen(g_sCreditNames[i]);
		AssertTrue(g_sCreditNames[i], length > 0 && length <= 32 && strlen(g_sCreditAreas[i]) > 0);
		AssertEq("the first page is this person's", g_iCreditPageOf[Credits_FirstPage(i)], i);
		pages += Credits_PageCount(i);
	}
	AssertEq("every page belongs to somebody", pages, sizeof(g_sCreditPages));
	AssertEq("one person for each page", sizeof(g_iCreditPageOf), sizeof(g_sCreditPages));
}

void Test_CreditPages()
{
	char what[96];
	for (int i = 0; i < sizeof(g_sCreditPages); i++)
	{
		int bytes = strlen(g_sCreditNames[g_iCreditPageOf[i]]) + strlen(g_sCreditPages[i]) + CREDITS_FRAME;
		Format(what, sizeof(what), "page %d of %s is %d bytes", i, g_sCreditNames[g_iCreditPageOf[i]], bytes);
		AssertTrue(what, bytes < 500);
	}
}

void Test_CreditMod()
{
	char line[HELP_CREDIT_LEN];
	Help_ModCredit("x10", line, sizeof(line), true);
	AssertTrue("names Sike", StrContains(line, "Sike") != -1);
	AssertTrue("is not cut", StrContains(line, "Jun.") == strlen(line) - 4);
	Help_ModCredit("x10", line, sizeof(line));
	AssertEq("only in Freak Fortress", StrContains(line, "Sike"), -1);
}
