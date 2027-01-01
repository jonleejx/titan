// The second half of test-titan-hunt-drop.sp: where a card falls, and what counts
// as a death. Included at its end, so it uses the bots and helpers of that file.

static int s_Asked;                // drops since the last step, and the reason of the last one
static char s_For[16];

/** The drops since the last step, kept for the checks: what a step sets up comes before them. */
static void Test_Asked()
{
	s_Asked = s_Deaths;
	strcopy(s_For, sizeof(s_For), s_Why);
	s_Deaths = 0;
	s_Why[0] = '\0';
}

void Step_Air()
{
	s_Real = true;
	Test_Ready(s_A, 2, TFClass_Soldier);
	float at[3];
	s_Real = false;
	AssertTrue("a place on the map", Test_Spot(at));
	s_Real = true;
	at[2] += 200.0;
	TeleportEntity(s_A, at, NULL_VECTOR, NULL_VECTOR);
	s_Give = 1;
	Test_Hit(s_A, s_B, 5000.0);
	AssertTrue("a card fell", Ground_Any());
}

void Step_Floor()
{
	float at[HUNT_CARDS][3];
	int cards = Test_Count("prop_dynamic", "titan_hunt_drop_", at);
	float down[3], floor[3];
	down = at[0];
	down[2] -= 2000.0;
	TR_TraceRayFilter(at[0], down, MASK_PLAYERSOLID, RayType_EndPoint, TitanSpots_TraceWorld);
	TR_GetEndPosition(floor);
	Ground_RemoveAll();
	Test_Ready(s_A, 2, TFClass_Soldier);
	Test_Asked();
	AssertEq("one card", cards, 1);
	PrintToServer("[test] the card is %.0f over the floor", at[0][2] - floor[2]);
	AssertTrue("at the height of every card", at[0][2] - floor[2] < 60.0);
}

void Step_ClassCalm()
{
	FakeClientCommand(s_A, "joinclass pyro");
}

void Step_ClassFight()
{
	Test_Asked();
	Test_Ready(s_A, 2, TFClass_Soldier);
	Test_Hit(s_A, s_B, 10.0);
	FakeClientCommand(s_A, "joinclass pyro");
	AssertEq("no drop without a fight", s_Asked, 0);
}

void Step_TeamCalm()
{
	Test_Asked();
	Test_Ready(s_A, 2, TFClass_Soldier);
	FakeClientCommand(s_A, "jointeam spectate");
	AssertEq("a drop in a fight", s_Asked, 1);
	AssertStrEq("for the class", s_For, "class");
}

void Step_TeamFight()
{
	Test_Asked();
	AssertEq("the player watches", GetClientTeam(s_A), 1);
	Test_Ready(s_A, 2, TFClass_Soldier);
	Test_Hit(s_A, s_B, 10.0);
	FakeClientCommand(s_A, "jointeam spectate");
	AssertEq("no drop without a fight", s_Asked, 0);
}

void Step_Feign()
{
	Test_Asked();
	AssertEq("the player watches", GetClientTeam(s_A), 1);
	Test_Ready(s_A, 2, TFClass_Spy);
	Event death = CreateEvent("player_death", true);
	death.SetInt("userid", GetClientUserId(s_A));
	death.SetInt("attacker", GetClientUserId(s_B));
	death.SetInt("death_flags", TF_DEATHFLAG_DEADRINGER);
	death.Fire(true);
	AssertEq("a drop in a fight", s_Asked, 1);
	AssertStrEq("for the team", s_For, "team");
}

void Step_Kill()
{
	Test_Asked();
	ForcePlayerSuicide(s_A);
	AssertEq("no drop for a Dead Ringer", s_Asked, 0);
}

void Step_Leave()
{
	Test_Asked();
	Test_Ready(s_A, 2, TFClass_Soldier);
	Test_Hit(s_A, s_B, 10.0);
	KickClient(s_A, "test");
	CreateTimer(0.5, Timer_Left);
	AssertEq("a drop", s_Asked, 1);
	AssertStrEq("it is a death", s_For, "death");
}

public Action Timer_Left(Handle timer)
{
	Tests_Run("the player left", Step_Left);
	return Plugin_Stop;
}

void Step_Left()
{
	Test_Asked();
	AssertEq("a drop", s_Asked, 1);
	AssertStrEq("for leaving", s_For, "left");
}
