// titan-players: !credits, everybody from outside the team who helped build
// Titan (#6998). The names and their work are in credits_data.sp, written from
// the same list as titan.tf/contributors and CONTRIBUTORS.md.
//
// !credits was another name of !bal: it still says the balance in chat. The
// server console gets the list as text.

#include <titan/menu>
#include <titan/common/wrap>

#define CREDITS_TITLE "Who helped build Titan"
#define CREDITS_THANKS "Thank you! Pick a name to see the work."
#define CREDITS_MOD_TITLE "Who made %s"
#define CREDITS_PATH "/contributors"

static int g_iCreditsPage[MAXPLAYERS + 1]; // the page of g_sCreditPages a player looks at
static int g_iCreditsFirst[MAXPLAYERS + 1]; // the place in the list Back returns to

void Credits_Init()
{
	RegConsoleCmd("sm_credits", Command_Credits, "Show who helped build Titan, and your credits");
	RegConsoleCmd("sm_contributors", Command_Credits, "Show who helped build Titan");
	LogMessage("credits: %d names and %d pages in !credits", sizeof(g_sCreditNames), sizeof(g_sCreditPages));
}

public Action Command_Credits(int client, int args)
{
	if (client == 0)
	{
		for (int i = 0; i < sizeof(g_sCreditNames); i++)
		{
			PrintToServer("%s: %s", g_sCreditNames[i], g_sCreditAreas[i]);
		}
		return Plugin_Handled;
	}
	if (!Players_IsHuman(client))
	{
		return Plugin_Handled;
	}
	char command[32];
	GetCmdArg(0, command, sizeof(command));
	if (StrEqual(command, "sm_credits", false) && CommandExists("sm_bal"))
	{
		ReplySource before = SetCmdReplySource(SM_REPLY_TO_CHAT);
		FakeClientCommand(client, "sm_bal");
		SetCmdReplySource(before);
	}
	Credits_Show(client, 0);
	return Plugin_Handled;
}

/** The list of names, from row `first` on. */
static void Credits_Show(int client, int first)
{
	Menu menu = new Menu(Menu_Credits);
	TitanMenu_SetTitle(menu, CREDITS_TITLE, CREDITS_THANKS);
	char mod[HELP_MOD_LEN], row[HELP_LABEL_LEN], info[8];
	if (Help_ActiveMod(mod, sizeof(mod)))
	{
		Format(row, sizeof(row), CREDITS_MOD_TITLE, mod);
		menu.AddItem("mod", row);
	}
	for (int i = 0; i < sizeof(g_sCreditNames); i++)
	{
		IntToString(i, info, sizeof(info));
		menu.AddItem(info, g_sCreditNames[i]);
	}
	menu.AddItem("site", "All of it on titan.tf");
	menu.DisplayAt(client, first, MENU_TIME_FOREVER);
}

public int Menu_Credits(Menu menu, MenuAction action, int client, int item)
{
	if (action == MenuAction_End)
	{
		delete menu;
	}
	else if (action == MenuAction_Select)
	{
		char info[8];
		menu.GetItem(item, info, sizeof(info));
		g_iCreditsFirst[client] = item - item % menu.Pagination;
		if (StrEqual(info, "site"))
		{
			Motd_OpenSite(client, CREDITS_PATH);
		}
		else if (StrEqual(info, "mod"))
		{
			Credits_ShowMod(client);
		}
		else
		{
			Credits_ShowPage(client, Credits_FirstPage(StringToInt(info)));
		}
	}
	return 0;
}

/** One page of a person's work. */
static void Credits_ShowPage(int client, int page)
{
	int person = g_iCreditPageOf[page];
	int first = Credits_FirstPage(person);
	int pages = Credits_PageCount(person);
	g_iCreditsPage[client] = page;
	Panel panel = TitanMenu_Page(g_sCreditNames[person], page - first + 1, pages);
	panel.DrawText(g_sCreditPages[page]);
	TitanMenu_PageEnd(panel, true, page + 1 < first + pages);
	panel.Send(client, Panel_Credits, MENU_TIME_FOREVER);
	delete panel;
}

/** Who made the x10 or x1000 mod and, in Freak Fortress, its balance. */
static void Credits_ShowMod(int client)
{
	char mod[HELP_MOD_LEN], line[HELP_CREDIT_LEN], title[HELP_LABEL_LEN];
	if (!Help_ActiveMod(mod, sizeof(mod)) || !Help_ModCredit(mod, line, sizeof(line), Players_ServerTypeContains("Freak Fortress")))
	{
		Credits_Show(client, 0);
		return;
	}
	g_iCreditsPage[client] = -1;
	Format(title, sizeof(title), CREDITS_MOD_TITLE, mod);
	Titan_WrapText(line, line, sizeof(line), HELP_LINE_WIDTH);
	Panel panel = TitanMenu_Page(title);
	panel.DrawText(line);
	TitanMenu_PageEnd(panel, true, false);
	panel.Send(client, Panel_Credits, MENU_TIME_FOREVER);
	delete panel;
}

public int Panel_Credits(Menu menu, MenuAction action, int client, int key)
{
	if (action != MenuAction_Select)
	{
		return 0;
	}
	int page = g_iCreditsPage[client];
	if (key == TITAN_MENU_KEY_NEXT && page >= 0)
	{
		Credits_ShowPage(client, page + 1);
	}
	else if (key == TITAN_MENU_KEY_BACK && page > 0 && g_iCreditPageOf[page - 1] == g_iCreditPageOf[page])
	{
		Credits_ShowPage(client, page - 1);
	}
	else if (key == TITAN_MENU_KEY_BACK)
	{
		Credits_Show(client, g_iCreditsFirst[client]);
	}
	return 0;
}
