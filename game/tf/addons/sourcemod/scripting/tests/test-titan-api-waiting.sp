// Tests of titan-api/waiting.sp on a real SQLite file: what is still in the send queue when a player joins counts
// again, once (#6912). Run: game/tests/plugin-tests.sh "titan-api-waiting" <out>.
#pragma semicolon 1
#pragma newdecls required

#include <sourcemod>
#include <ripext>
#undef REQUIRE_PLUGIN
#include <titan/api>
#define REQUIRE_PLUGIN

#include "harness.sp"

#include "../titan-api/pure.sp"
#include "../titan-api/lanes_pure.sp"
#include "../titan-api/globals.sp"

#define CLIENT 1

int s_iSettled;

// What the files under test use of the rest of titan-api.
int TitanAPI_NowInternal() { return GetTime(); }
int SeqFromEventId(const char[] id) { return StringToInt(id); }
bool Players_HasSession(int client) { return client == CLIENT; }
bool Outbox_Emit(int client, const char[] type, JSONObject payload, TitanEmitFlags flags, char[] eventId, int maxlen) { return client == CLIENT && type[0] != '\0' && payload != null && flags == TitanEmit_Default && eventId[0] == '\0' && maxlen > 0; }
void Players_SetOnlyHere(int client, const char[] path, const char[] value) { g_Flat[client].SetString(path, value); }
void Players_FireSectionsUpdated(int client, ArrayList sections) { AssertTrue("nobody hears of it here", client == 0 && sections == null); }
void Counters_SettleInFlight(int client, const char[] flightKey) { s_iSettled += client == CLIENT && flightKey[0] != '\0' ? 1 : 0; }

DBStatement Store_Prepare(const char[] sql)
{
	char error[256];
	DBStatement stmt = SQL_PrepareQuery(g_DB, sql, error, sizeof(error));
	if (stmt == null)
	{
		PrintToServer("prepare failed: %s", error);
	}
	AssertTrue("the statement is valid", stmt != null);
	return stmt;
}

bool Store_Exec(DBStatement stmt)
{
	return SQL_Execute(stmt);
}

#include "../titan-api/held.sp"
#include "../titan-api/settings.sp"
#include "../titan-api/waiting.sp"

public Plugin myinfo =
{
	name = "Titan tests: titan-api waiting",
	author = "Titan",
	description = "SourceMod tests of titan-api/waiting.sp",
	version = "1.0.0",
	url = "https://titan.tf"
};

public void OnPluginStart()
{
	Tests_Begin("titan-api-waiting");
	char error[256];
	g_DB = SQLite_UseDatabase("titan_test_waiting", error, sizeof(error));
	AssertTrue("the test database opens", g_DB != null);
	Run("DROP TABLE IF EXISTS outbox");
	Run("CREATE TABLE outbox (seq INTEGER PRIMARY KEY AUTOINCREMENT, type TEXT NOT NULL, steamid TEXT NOT NULL, payload TEXT NOT NULL)");
	strcopy(g_sSteamId[CLIENT], sizeof(g_sSteamId[]), "P1");
	Tests_Run("Nothing waits", Test_Empty);
	Tests_Run("Points that wait count once, under their own row", Test_Points);
	Tests_Run("The newest change of a setting", Test_Settings);
	Tests_Run("A very long queue", Test_Many);
	Run("DROP TABLE outbox");
	delete g_DB;
	Tests_End();
}

void Run(const char[] sql)
{
	bool ok = SQL_FastQuery(g_DB, sql);
	AssertTrue("the query ran", ok);
}

/** The player joins: nothing in memory but the stored value of two settings. */
void Join()
{
	delete g_Flat[CLIENT];
	delete g_CountersInFlight[CLIENT];
	delete g_CountersInFlightBySeq[CLIENT];
	g_Flat[CLIENT] = new StringMap();
	g_Flat[CLIENT].SetString("settings.hideEffects", "5");
	g_Flat[CLIENT].SetString("settings.other", "7");
	g_CountersInFlight[CLIENT] = new StringMap();
	g_CountersInFlightBySeq[CLIENT] = new StringMap();
	Waiting_Restore(CLIENT);
}

int Points(const char[] key)
{
	int value = 0;
	g_CountersInFlight[CLIENT].GetValue(key, value);
	return value;
}

void AssertSetting(const char[] path, const char[] expected)
{
	char value[VALUE_LEN];
	g_Flat[CLIENT].GetString(path, value, sizeof(value));
	AssertStrEq(path, value, expected);
}

void Test_Empty()
{
	Join();
	AssertEq("no points", g_CountersInFlight[CLIENT].Size, 0);
	AssertSetting("settings.hideEffects", "5");
}

void Test_Points()
{
	Run("INSERT INTO outbox (seq, type, steamid, payload) VALUES (5, 'counters.delta', 'P1', '{\"counters\":[{\"delta\":2,\"key\":\"xp:kill\"},{\"delta\":3,\"key\":\"contract:a\"}],\"from\":1,\"to\":2}')");
	Run("INSERT INTO outbox (seq, type, steamid, payload) VALUES (6, 'counters.delta', 'P2', '{\"counters\":[{\"delta\":50,\"key\":\"xp:kill\"}],\"from\":1,\"to\":2}')");
	Run("INSERT INTO outbox (seq, type, steamid, payload) VALUES (7, 'session.start', 'P1', '{}')");
	Run("INSERT INTO outbox (seq, type, steamid, payload) VALUES (8, 'counters.delta', 'P1', '{\"counters\":[{\"delta\":4,\"key\":\"xp:kill\"}],\"from\":2,\"to\":3}')");
	Join();
	AssertEq("both rows of the player", Points("xp:kill"), 6);
	AssertEq("the other counter", Points("contract:a"), 3);
	AssertEq("one entry for each row", g_CountersInFlightBySeq[CLIENT].Size, 2);
	StringMap row;
	int delta;
	AssertTrue("under the number of the row", g_CountersInFlightBySeq[CLIENT].GetValue("8", row) && row.GetValue("xp:kill", delta));
	AssertEq("with its own points", delta, 4);
	Waiting_Restore(CLIENT);
	AssertEq("a second look adds nothing", Points("xp:kill"), 6);
	AssertEq("and takes nothing off", s_iSettled, 0);
}

void Test_Settings()
{
	Run("INSERT INTO outbox (seq, type, steamid, payload) VALUES (10, 'player.settings.set', 'P1', '{\"patch\":{\"hideEffects\":1,\"chatPrefix\":\"a\"}}')");
	Run("INSERT INTO outbox (seq, type, steamid, payload) VALUES (11, 'player.settings.set', 'P1', '{\"patch\":{\"hideEffects\":0}}')");
	Run("INSERT INTO outbox (seq, type, steamid, payload) VALUES (12, 'player.settings.set', 'P2', '{\"patch\":{\"other\":9}}')");
	Join();
	AssertSetting("settings.hideEffects", "0");
	AssertSetting("settings.chatPrefix", "a");
	AssertSetting("settings.other", "7");
	AssertEq("the points are there too", Points("xp:kill"), 6);
}

void Test_Many()
{
	Run("DELETE FROM outbox");
	Run("WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 1000) INSERT INTO outbox (seq, type, steamid, payload) SELECT i, 'counters.delta', 'P1', '{\"counters\":[{\"delta\":1,\"key\":\"xp:kill\"}],\"from\":1,\"to\":2}' FROM n");
	float start = GetEngineTime();
	Join();
	PrintToServer("%d rows took %.1f ms", WAITING_ROWS, (GetEngineTime() - start) * 1000.0);
	AssertEq("the newest rows", Points("xp:kill"), WAITING_ROWS);
	StringMap row;
	AssertTrue("the last one is in", g_CountersInFlightBySeq[CLIENT].GetValue("1000", row));
	AssertTrue("the first one is not", !g_CountersInFlightBySeq[CLIENT].GetValue("1", row));
}
