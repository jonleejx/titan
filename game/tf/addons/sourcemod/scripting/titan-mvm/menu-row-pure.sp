// titan-mvm: one row of the !missions, !upgrades and !upgradeorder menus. Included by menu.sp and by
// tests/test-titan-mvm-records.sp on its own. Needs <sourcemod>.

#include <titan/menu>
#include <titan/common/fit>

/**
 * "name rest" on one line when it fits the 32 letters of a menu row, else `rest` on a line of its own:
 * TF2 never wraps a menu, so a longer row ran off the screen with its price or wave count.
 * A name over 32 letters ends in "..", `rest` is never cut. The row has a FIT_NAME mark: Titan_FitMenu.
 */
stock void MenuRow_Text(const char[] name, const char[] rest, char[] out, int maxlen)
{
	char first[TITAN_MENU_WIDTH * 4 + 4];
	TitanMenu_Fit(first, sizeof(first), name);
	if (rest[0] == '\0')
	{
		FormatEx(out, maxlen, FIT_NAME, first);
		return;
	}
	bool fits = strlen(name) + 1 + strlen(rest) <= TITAN_MENU_WIDTH;
	FormatEx(out, maxlen, fits ? (FIT_NAME ... " %s") : (FIT_NAME ... "\n   %s"), first, rest);
}
