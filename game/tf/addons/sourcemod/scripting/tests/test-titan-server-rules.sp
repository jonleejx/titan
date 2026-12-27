// Tests of titan-server/plugin-rules.sp (#329): which plugins stay on.
#pragma semicolon 1
#pragma newdecls required

#include <sourcemod>

#include "harness.sp"
#include "../titan-server/plugin-rules.sp"

public Plugin myinfo =
{
	name = "Titan tests: titan-server plugin rules",
	author = "Titan",
	description = "SourceMod tests of titan-server/plugin-rules.sp",
	version = "1.0.0",
	url = "https://titan.tf"
};

public void OnPluginStart()
{
	Tests_Begin("titan-server-rules");
	Tests_Run("Rules_IsCore core and moderation plugins are never off", Test_RulesCore);
	Tests_Run("Rules_KeepNeeded a plugin others need stays on with them", Test_RulesNeeded);
	Tests_Run("Rules_Missing a plugin that every MvM server has", Test_RulesMissing);
	Tests_End();
}

void Test_RulesCore()
{
	AssertTrue("titan-api", Rules_IsCore("titan-api.smx"));
	AssertTrue("any case", Rules_IsCore("StAC.smx"));
	AssertTrue("in a folder", Rules_IsCore("admin/basebans.smx"));
	AssertFalse("a feature", Rules_IsCore("titan-tf2loadout.smx"));
	AssertFalse("a longer name", Rules_IsCore("my-stac.smx"));
	AssertFalse("empty", Rules_IsCore(""));
	AssertTrue("others need it", Rules_IsNeeded("titan-law.smx"));
	AssertFalse("it needs another", Rules_IsNeeded("titan-quests.smx"));
}

void Test_RulesNeeded()
{
	ArrayList have = new ArrayList(ByteCountToCells(PLUGINS_FILE_LEN));
	ArrayList off = new ArrayList(ByteCountToCells(PLUGINS_FILE_LEN));
	char user[PLUGINS_FILE_LEN];
	have.PushString("titan-law.smx");
	have.PushString("titan-quests.smx");
	have.PushString("titan-tf2loadout.smx");
	off.PushString("titan-tf2loadout.smx");
	off.PushString("titan-law.smx");
	AssertTrue("quests is on", Rules_NeededBy("titan-law.smx", have, off, user, sizeof(user)));
	AssertStrEq("and named", user, "titan-quests.smx");
	AssertFalse("nothing needs the loadouts", Rules_NeededBy("titan-tf2loadout.smx", have, off, user, sizeof(user)));
	AssertTrue("one stays on", Rules_KeepNeeded(off, have) == 1);
	AssertTrue("the other one is still off", off.Length == 1 && off.FindString("titan-tf2loadout.smx") == 0);
	off.PushString("titan-law.smx");
	off.PushString("Titan-Quests.smx");
	AssertTrue("both off: nothing stays", Rules_KeepNeeded(off, have) == 0 && off.Length == 3);
	have.Clear();
	AssertTrue("nothing there needs it", Rules_KeepNeeded(off, have) == 0);
	delete have;
	delete off;
}

void Test_RulesMissing()
{
	ArrayList files = new ArrayList(ByteCountToCells(PLUGINS_FILE_LEN));
	ArrayList missing = new ArrayList(ByteCountToCells(PLUGINS_FILE_LEN));
	files.PushString("titan-api.smx");
	Rules_Missing(files, missing);
	AssertTrue("not an MvM server", missing.Length == 0);
	files.PushString("disabled/mvm_headshots.smx");
	files.PushString("translationhook.smx");
	Rules_Missing(files, missing);
	AssertTrue("one MvM plugin makes no MvM server", missing.Length == 0);
	for (int i = 0; i < sizeof(s_RulesMvm); i++)
	{
		if (!StrEqual(s_RulesMvm[i], "titan-ma-balance.smx") && files.FindString(s_RulesMvm[i]) == -1)
		{
			files.PushString(s_RulesMvm[i]);
		}
	}
	Rules_Missing(files, missing);
	AssertTrue("the one that is not there", missing.Length == 1 && missing.FindString("titan-ma-balance.smx") == 0);
	files.PushString("titan-ma-balance.smx");
	Rules_Missing(files, missing);
	AssertTrue("all there", missing.Length == 0);
	delete files;
	delete missing;
}
