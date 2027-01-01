// Test of titan-hunt's dropped cards on a real TF2 server (#6859): the real
// modules, two bots and a website that answers at once. What lies on the map,
// what it shows, who can take it, and what counts as a death. Takes a minute.
//
//   gh workflow run plugin-tests.yml -f plugins=titan-hunt-drop
#pragma semicolon 1
#pragma newdecls required

#include <sourcemod>
#include <sdktools>
#include <sdkhooks>
#include <tf2>
#include <tf2_stocks>
#include <ripext>
#undef REQUIRE_PLUGIN
#include <titan/api>
#include <titan/common/chat>
#include <titan/common/entity>
#include <titan/common/tf2>
#include <titan/common/worldtext>
#include <titan/events/presentation-gamemodes>
#include <titan/nopay>
#include <titan/spots>
#include <titan/spots/snap>
#include <titan/afk>
#include <titan/chat>
#include <titan/modes>

#include "harness.sp"

#define TEST_SECONDS 18            // a card lies here so long
#define EF_NODRAW 32

bool s_Real;                       // the bots count as players
int s_Give;                        // cards of the next death
static int s_Serial;
int s_Deaths;                      // drops the website was asked for
char s_Why[16];
static int s_Claims;
int s_A;
int s_B;
static int s_Step;
static float s_NextAt;
static int s_Off;                  // looks at a card that blinks
static int s_On;

bool Test_IsFake(int client)
{
	return !s_Real && IsFakeClient(client);
}

bool Test_Auth(int client, AuthIdType type, char[] id, int maxlen)
{
	return type == AuthId_SteamID64 && FormatEx(id, maxlen, "bot-%d", client) > 0;
}

void Test_Clean(char[] text, int maxlen)
{
	ReplaceString(text, maxlen, "\x07", "");
}

// The game and the website, as the modules below see them.
#define IsFakeClient Test_IsFake
#define GetClientAuthId Test_Auth
#define TitanAPI_SanitizeRemoteText Test_Clean
#define TitanAPI_EmitWithCallback Test_Emit

#include "../titan-hunt/hunt_pure.sp"
#include "../titan-hunt/drop_pure.sp"
#include "../titan-hunt/globals.sp"
#include "../titan-hunt/prop.sp"
#include "../titan-hunt/place.sp"
#include "../titan-hunt/clue.sp"
#include "../titan-hunt/claim.sp"
#include "../titan-hunt/card.sp"
#include "../titan-hunt/holders.sp"
#include "../titan-hunt/ground.sp"
#include "../titan-hunt/fall.sp"

public Plugin myinfo =
{
	name = "Titan tests: titan-hunt, dropped cards",
	author = "Titan",
	description = "Dropped Hunt Cards on a real server",
	version = "1.0.0",
	url = "https://titan.tf"
};

/** The website: a death gets `s_Give` cards, a claim the card. */
bool Test_Emit(int client, const char[] type, JSONObject payload, TitanEmitFlags flags, TitanResultCallback callback, any data = 0)
{
	JSONObject result = new JSONObject();
	if (StrEqual(type, TITAN_EV_HUNT_CARD_DROP))
	{
		char death[DROP_ID_LEN];
		payload.GetString("death", death, sizeof(death));
		payload.GetString("why", s_Why, sizeof(s_Why));
		s_Deaths++;
		JSONArray cards = Test_Cards(death, s_Give);
		s_Give = 0;
		result.Set("cards", cards);
		delete cards;
	}
	else
	{
		s_Claims++;
		result.SetString("result", "yours");
		result.SetInt("found", 1);
	}
	Call_StartFunction(null, callback);
	Call_PushCell(TitanEvent_Applied);
	Call_PushString("test:1");
	Call_PushString("");
	Call_PushCell(result);
	Call_PushCell(data);
	Call_Finish();
	delete result;
	return true;
}

static JSONArray Test_Cards(const char[] death, int count)
{
	JSONArray cards = new JSONArray();
	char text[32];
	for (int i = 1; i <= count; i++)
	{
		JSONObject card = new JSONObject();
		card.SetInt("card", i);
		card.SetString("death", death);
		FormatEx(text, sizeof(text), "drop-%d", ++s_Serial);
		card.SetString("drop", text);
		FormatEx(text, sizeof(text), "Test Card %d", i);
		card.SetString("name", text);
		card.SetInt("left", TEST_SECONDS);
		cards.Push(card);
		delete card;
	}
	return cards;
}

public void OnPluginStart()
{
	Tests_Begin("titan-hunt-drop");
	g_bApi = true;
	Fall_Init();
	HookEvent("player_hurt", Event_TestHurt);
	HookEvent("player_disconnect", Event_TestLeave, EventHookMode_Pre);
	HookEvent("teamplay_round_start", Event_TestRound);
	// No waiting for players: its end starts a new round in the middle of a step.
	FindConVar("mp_waitingforplayers_time").SetInt(0);
	s_A = CreateFakeClient("Holder");
	s_B = CreateFakeClient("Finder");
	CreateTimer(0.1, Timer_Steps, _, TIMER_REPEAT);
	s_NextAt = GetEngineTime() + 2.0;
}

public void OnPluginEnd()
{
	Ground_RemoveAll();
	Test_Kick(s_A);
	Test_Kick(s_B);
	TitanSpots_Cleanup();
}

static void Test_Kick(int client)
{
	if (client > 0 && IsClientInGame(client))
	{
		KickClient(client, "the test is over");
	}
}

public Action Timer_Steps(Handle timer)
{
	float now = GetEngineTime();
	if (now < s_NextAt)
	{
		return Plugin_Continue;
	}
	switch (s_Step++)
	{
		case 0: Test_Step(8.0, "two bots came", Step_Came);
		case 1: Test_Step(1.0, "two bots play", Step_Bots);
		case 2: Test_Step(8.0, "the holder is known", Step_Holder);
		case 3: Test_Step(1.0, "nine cards fall", Step_Die);
		case 4: Test_Step(1.0, "each can be seen", Step_Seen);
		case 5: Test_Step(1.0, "a bot takes none", Step_Bot);
		case 6: Test_Step(1.0, "another player takes one", Step_Take);
		case 7: Test_Step(3.0, "a new round clears the map", Step_Clear);
		case 8: Test_Step(1.0, "the card came back", Step_Back);
		case 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20: Test_Look();
		case 21: Test_Step(10.0, "they blink at the end", Step_Blinked);
		case 22: Test_Step(1.0, "after the time nothing is left", Step_Over);
		case 23: Test_Step(1.0, "high in the air", Step_Air);
		case 24: Test_Step(2.5, "on the floor below", Step_Floor);
		case 25: Test_Step(1.5, "another class outside a fight", Step_ClassCalm);
		case 26: Test_Step(2.5, "another class in a fight", Step_ClassFight);
		// TF2 takes one change of team in two seconds.
		case 27: Test_Step(2.5, "another team outside a fight", Step_TeamCalm);
		case 28: Test_Step(2.5, "another team in a fight", Step_TeamFight);
		case 29: Test_Step(0.5, "a feigned death", Step_Feign);
		case 30: Test_Step(2.5, "by the player's own hand", Step_Kill);
		case 31: Test_Step(1.0, "leaving in a fight", Step_Leave);
		default:
		{
			Tests_End();
			return Plugin_Stop;
		}
	}
	return Plugin_Continue;
}

static void Test_Step(float wait, const char[] name, Function step)
{
	s_NextAt = GetEngineTime() + wait;
	Tests_Run(name, step);
}

/** Alive, on a team, at a place of the map where a player can stand. */
void Test_Ready(int client, int team, TFClassType class)
{
	if (GetClientTeam(client) != team)
	{
		ChangeClientTeam(client, team);
	}
	TF2_SetPlayerClass(client, class);
	TF2_RespawnPlayer(client);
	SetEntProp(client, Prop_Data, "m_takedamage", 2);
	Fall_ResetClient(client); // no fight is left over
}

void Test_Hit(int victim, int attacker, float damage)
{
	TF2_RemoveCondition(victim, TFCond_Ubercharged);
	TF2_RemoveCondition(victim, TFCond_UberchargedHidden);
	int before = GetClientHealth(victim);
	// Through the hooks (the last argument), like a hit in a game.
	SDKHooks_TakeDamage(victim, attacker, attacker, damage, DMG_BULLET, -1, NULL_VECTOR, NULL_VECTOR, false);
	PrintToServer("[test] a hit of %.0f: %d health, then %d", damage, before, GetClientHealth(victim));
}

/** The entities of a class whose name starts with `name`; their places in `at`. */
int Test_Count(const char[] class, const char[] name, float at[HUNT_CARDS][3])
{
	char text[64];
	int count = 0;
	int entity = -1;
	while ((entity = FindEntityByClassname(entity, class)) != -1)
	{
		GetEntPropString(entity, Prop_Data, "m_iName", text, sizeof(text));
		if (name[0] != '\0' && StrContains(text, name) != 0)
		{
			continue;
		}
		if (count < HUNT_CARDS)
		{
			GetEntPropVector(entity, Prop_Data, "m_vecAbsOrigin", at[count]);
		}
		count++;
	}
	return count;
}

static int Test_Props()
{
	float at[HUNT_CARDS][3];
	return Test_Count("prop_dynamic", "titan_hunt_drop_", at);
}

static int Test_Texts()
{
	float at[HUNT_CARDS][3];
	return Test_Count("point_worldtext", "", at);
}

static int Test_Glows()
{
	float at[HUNT_CARDS][3];
	return Test_Count("tf_glow", "", at);
}

/** What the server does, for the log of a run that fails. */
public void Event_TestHurt(Event event, const char[] name, bool dontBroadcast)
{
	PrintToServer("[test] player %d hurt by %d, %d health left", GetClientOfUserId(event.GetInt("userid")), GetClientOfUserId(event.GetInt("attacker")), event.GetInt("health"));
}

public void Event_TestLeave(Event event, const char[] name, bool dontBroadcast)
{
	int client = GetClientOfUserId(event.GetInt("userid"));
	bool here = client > 0 && IsClientInGame(client);
	PrintToServer("[test] player %d leaves, in the game %d, alive %d", client, here, here && IsPlayerAlive(client));
}

public void Event_TestRound(Event event, const char[] name, bool dontBroadcast)
{
	PrintToServer("[test] a new round");
}

void Step_Came()
{
	AssertTrue("two bots came", s_A > 0 && s_B > 0);
	Test_Ready(s_A, 2, TFClass_Soldier);
	Test_Ready(s_B, 3, TFClass_Soldier);
	ServerCommand("mp_waitingforplayers_cancel 1");
}

void Step_Bots()
{
	Test_Ready(s_A, 2, TFClass_Soldier);
	Test_Ready(s_B, 3, TFClass_Soldier);
	AssertTrue("both live", IsPlayerAlive(s_A) && IsPlayerAlive(s_B));
}

/** The website names the holder. The eight seconds after it are for the walk over the map. */
void Step_Holder()
{
	s_Real = true;
	char id[32];
	FormatEx(id, sizeof(id), "bot-%d", s_A);
	JSONObject holder = new JSONObject();
	holder.SetString("steamId", id);
	holder.SetInt("cards", 9);
	JSONArray list = new JSONArray();
	list.Push(holder);
	JSONObject drops = new JSONObject();
	drops.SetInt("seconds", TEST_SECONDS);
	drops.Set("holders", list);
	Holders_Read(drops);
	delete holder;
	delete list;
	delete drops;
	AssertTrue("the holder is one", Holders_Has(s_A));
	AssertFalse("the other is none", Holders_Has(s_B));
}

/** A floor point players can reach, away from the spawn rooms. */
bool Test_Spot(float spot[3])
{
	TitanSpotOptions opt;
	opt.Init();
	opt.side = TitanSpotSide_Any;
	float spots[1][3];
	TitanSpotSource sources[1];
	bool found = TitanSpots_Find(spots, sources, opt) == 1;
	spot = spots[0];
	return found;
}

void Step_Die()
{
	s_Real = false; // the finder does not take them yet
	float spot[3];
	AssertTrue("a place on the map", Test_Spot(spot));
	TeleportEntity(s_A, spot, NULL_VECTOR, NULL_VECTOR);
	s_Real = true;
	s_Give = 9;
	s_Deaths = 0;
	Test_Hit(s_A, s_B, 5000.0);
	s_Real = false;
	AssertFalse("the holder is dead", IsPlayerAlive(s_A));
	AssertEq("the website was asked once", s_Deaths, 1);
	AssertStrEq("for a death", s_Why, "death");
	AssertTrue("cards lie here", Ground_Any());
}

void Step_Seen()
{
	float at[HUNT_CARDS][3];
	AssertEq("nine cards", Test_Count("prop_dynamic", "titan_hunt_drop_", at), 9);
	AssertEq("nine times over them", Test_Texts(), 9);
	AssertEq("nine glows", Test_Glows(), 9);
	float least = 99999.0;
	float most = 0.0;
	for (int i = 0; i < HUNT_CARDS; i++)
	{
		for (int j = 0; j < i; j++)
		{
			float away = GetVectorDistance(at[i], at[j]);
			least = away < least ? away : least;
			most = away > most ? away : most;
		}
	}
	PrintToServer("[test] nine cards, %.0f to %.0f apart", least, most);
	AssertTrue("apart from each other", least > 20.0);
	AssertTrue("and close together", most < 500.0);
	char clock[16];
	int text = FindEntityByClassname(-1, "point_worldtext");
	GetEntPropString(text, Prop_Send, "m_szText", clock, sizeof(clock));
	AssertTrue("the time is over the card", StrContains(clock, "0:1") == 0);
}

static void Test_OnCard(int client)
{
	float at[HUNT_CARDS][3];
	Test_Count("prop_dynamic", "titan_hunt_drop_", at);
	at[0][2] -= HUNT_FLOAT;
	TeleportEntity(client, at[0], NULL_VECTOR, NULL_VECTOR);
}

void Step_Bot()
{
	AssertEq("nobody took one", s_Claims, 0);
	Test_OnCard(s_B);
}

void Step_Take()
{
	AssertEq("a bot on a card takes none", s_Claims, 0);
	AssertEq("still nine", Test_Props(), 9);
	s_Real = true;
	Test_OnCard(s_B);
}

void Step_Clear()
{
	AssertTrue("the player took a card", s_Claims >= 1);
	AssertEq("each claim one card", Test_Props(), 9 - s_Claims);
	AssertEq("its time went too", Test_Texts(), 9 - s_Claims);
	AssertTrue("the finder is a holder now", Holders_Has(s_B));
	float away[3] = { 0.0, 0.0, 0.0 };
	AssertTrue("a place to go", Test_Spot(away));
	s_Real = false;
	TeleportEntity(s_B, away, NULL_VECTOR, NULL_VECTOR);
	int entity = -1;
	char name[64];
	while ((entity = FindEntityByClassname(entity, "prop_dynamic")) != -1)
	{
		GetEntPropString(entity, Prop_Data, "m_iName", name, sizeof(name));
		if (StrContains(name, "titan_hunt_drop_") == 0)
		{
			RemoveEntity(entity);
		}
	}
}

void Step_Back()
{
	AssertEq("all that lay there", Test_Props(), 9 - s_Claims);
	AssertEq("one time for each", Test_Texts(), 9 - s_Claims);
	AssertEq("one glow for each", Test_Glows(), 9 - s_Claims);
}

static void Test_Look()
{
	s_NextAt = GetEngineTime() + 0.1;
	int entity = -1;
	char name[64];
	while ((entity = FindEntityByClassname(entity, "prop_dynamic")) != -1)
	{
		GetEntPropString(entity, Prop_Data, "m_iName", name, sizeof(name));
		if (StrContains(name, "titan_hunt_drop_") == 0)
		{
			if (GetEntProp(entity, Prop_Send, "m_fEffects") & EF_NODRAW)
			{
				s_Off++;
			}
			else
			{
				s_On++;
			}
			return;
		}
	}
}

void Step_Blinked()
{
	PrintToServer("[test] seen on %d times, off %d times", s_On, s_Off);
	AssertTrue("on and off", s_On > 1 && s_Off > 1);
}

void Step_Over()
{
	AssertFalse("no card lies here", Ground_Any());
	AssertEq("no card on the map", Test_Props(), 0);
	AssertEq("no time", Test_Texts(), 0);
	AssertEq("no glow", Test_Glows(), 0);
	AssertTrue("the first drop is over", Drop_IsOver("drop-1"));
}

#include "hunt-drop-deaths.sp"
