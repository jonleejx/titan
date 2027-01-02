// titan-mvm auto-upgrade: the kit is given once per batch, not after each level (titantf/titan#6866).
//
// After every buy TF2 gives the player their whole kit again (CTFPlayer::Regenerate). That takes a weapon that is not in
// their own loadout, such as a custom one, and it is back a moment later. So in a batch only the first level went on that
// weapon and the others on the player's own one. Then they moved over (autoupgrade-carry.sp), what did not fit was paid
// back, and the next batch bought it again: a weapon given every half second for as long as there was cash.
//
// The kit of this player is held back while a batch runs, and given once at its end, the way TF2 asked for it. The hook is
// the one of upgrade-refund.sp. Without the gamedata (tf2.titan.txt) TF2 gives it after each level, as before.
// A kit that no batch asked for (bought by hand at the station, a spawn) takes the custom weapon too. No batch begins until
// it is back: AutoCarry_Comes in autoupgrade-carry-hands.sp.
//
// Log: autoupgrade: <steamid> gets the kit once, not <n> times (#6866)

static int s_iKitClient;     // whose batch runs now, 0 nobody's
static int s_iKitTick;       // a batch is over in the tick it began, also when it broke off
static int s_iKitHeld;
static bool s_bKitFill;      // what TF2 asked for: health and ammo too?

/** A batch begins. */
void AutoKit_Begin(int client)
{
	s_iKitClient = UpRefund_CanHold() ? client : 0;
	s_iKitTick = GetGameTickCount();
	s_iKitHeld = 0;
	s_bKitFill = false;
}

/** From UpRefund_OnKit: true when TF2 has to leave it for now. */
bool AutoKit_Holds(int client, bool fill)
{
	if (s_iKitClient == 0 || client != s_iKitClient || GetGameTickCount() != s_iKitTick)
	{
		return false;
	}
	s_iKitHeld++;
	s_bKitFill = s_bKitFill || fill;
	return true;
}

/** The batch is over: the kit, when TF2 wanted to give it. */
void AutoKit_End(int client)
{
	bool give = s_iKitClient == client && s_iKitHeld > 0;
	s_iKitClient = 0;
	if (!give || !IsPlayerAlive(client))
	{
		return;
	}
	UpRefund_GiveKit(client, s_bKitFill);
	if (s_iKitHeld > 1)
	{
		char steamid[32];
		AutoUpgrade_SteamId(client, steamid, sizeof(steamid));
		LogMessage("autoupgrade: %s gets the kit once, not %d times (#6866)", steamid, s_iKitHeld);
	}
}
