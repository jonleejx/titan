// titan-players: where the pages of each person start in credits_data.sp
// (#6998). No game calls here, so tests/players-credits.sp can include it.

/** The first page of a person. */
int Credits_FirstPage(int person)
{
	int page = 0;
	while (page < sizeof(g_iCreditPageOf) - 1 && g_iCreditPageOf[page] < person)
	{
		page++;
	}
	return page;
}

/** How many pages a person has. */
int Credits_PageCount(int person)
{
	int count = 0;
	for (int i = 0; i < sizeof(g_iCreditPageOf); i++)
	{
		count += g_iCreditPageOf[i] == person ? 1 : 0;
	}
	return count;
}
