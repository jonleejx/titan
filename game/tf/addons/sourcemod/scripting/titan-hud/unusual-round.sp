// titan-hud: the Unusual effects (unusual.sp) at the end of a round. The game
// removes every effect itself when the next round starts, and sparks that never
// fade would stay in the air until the map ends (#4448, #6892). So they end just
// before that, like lost trails and respawn effects, and none is made until the
// round has started. Unusual_Tick and BTitle_Sync then make them again.

/** The next round is about to start: Unusual_Create makes nothing. */
bool g_bUnusualQuiet;

public void Event_UnusualRoundWin(Event event, const char[] name, bool dontBroadcast)
{
	CreateTimer(Titan_EffectsRoundEnd(), Timer_UnusualRoundEnd, _, TIMER_FLAG_NO_MAPCHANGE);
}

public Action Timer_UnusualRoundEnd(Handle timer)
{
	g_bUnusualQuiet = true;
	Unusual_RemoveAll();
	CreateTimer(EFFECT_ROUND_QUIET, Timer_UnusualRoundStarted);
	return Plugin_Stop;
}

public Action Timer_UnusualRoundStarted(Handle timer)
{
	g_bUnusualQuiet = false;
	return Plugin_Stop;
}
