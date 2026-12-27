// titan-mvm: the credits each defender has in upgrades this mission, for the progress part of the robot
// scaling (#139, scale.sp). Used by scale.sp.
//
// Spend is a drop in a defender's cash (upgrades, canteens, buybacks), sampled each second.
//   a refund or a sold upgrade   takes off what it gave back, so buying again counts once (#2710)
//   a lost wave                  puts it back to the end of the last won wave, as TF2 does with upgrades and cash:
//                                what was bought before the lost wave started is gone too
//   a jump to another wave       keeps it: TF2 keeps the upgrades (#2711)
//   another mission or a restart starts at 0
//   a player who leaves          has theirs again when they come back: TF2 keeps their upgrades

static int s_iSpendUser[MAXPLAYERS + 1];      // userid the spend below belongs to
static int s_iSpend[MAXPLAYERS + 1];          // credits spent this mission
static int s_iSpendWave[MAXPLAYERS + 1];      // ... at the last checkpoint: a won wave or a jump
static int s_iSpendCash[MAXPLAYERS + 1] = { SCALE_NO_CASH, ... };  // cash at the last sample
static StringMap s_hSpendKept;                // account id: spend and spend at the checkpoint, also of who left

/** From Scale_Init. */
void ScaleSpend_Init()
{
	s_hSpendKept = new StringMap();
	HookEvent("mvm_wave_complete", Event_SpendWon, EventHookMode_PostNoCopy);
	HookEvent("mvm_wave_failed", Event_SpendFailed, EventHookMode_PostNoCopy);
	HookEventEx("mvm_reset_stats", Event_SpendReset, EventHookMode_PostNoCopy);
}

/** Credits spent this mission, on average over the human defenders now on RED. */
int ScaleSpend_Average()
{
	int total = 0;
	int count = 0;
	for (int client = 1; client <= MaxClients; client++)
	{
		if (Mvm_IsHuman(client) && GetClientTeam(client) == view_as<int>(TFTeam_Red))
		{
			count++;
			if (s_iSpendUser[client] == GetClientUserId(client))
			{
				total = Cash_Sum(total, s_iSpend[client]);
			}
		}
	}
	return count == 0 ? 0 : total / count;
}

/** Remember the player's spend for when they leave and come back. */
static void ScaleSpend_Keep(int client)
{
	int account = GetSteamAccountID(client);
	if (account == 0)
	{
		return;
	}
	char key[16];
	IntToString(account, key, sizeof(key));
	int kept[2];
	kept[0] = s_iSpend[client];
	kept[1] = s_iSpendWave[client];
	s_hSpendKept.SetArray(key, kept, sizeof(kept));
}

/** The spend of a player who was here before in this mission, 0 for a new one. */
static void ScaleSpend_Load(int client)
{
	char key[16];
	IntToString(GetSteamAccountID(client), key, sizeof(key));
	int kept[2];
	s_hSpendKept.GetArray(key, kept, sizeof(kept));
	s_iSpend[client] = kept[0];
	s_iSpendWave[client] = kept[1];
}

/** Everyone remembered: the checkpoint becomes what they have now (`failed` false), or the other way round. */
static void ScaleSpend_KeptWave(bool failed)
{
	StringMapSnapshot accounts = s_hSpendKept.Snapshot();
	char key[16];
	int kept[2];
	for (int i = 0; i < accounts.Length; i++)
	{
		accounts.GetKey(i, key, sizeof(key));
		s_hSpendKept.GetArray(key, kept, sizeof(kept));
		if (failed)
		{
			kept[0] = kept[1];
		}
		else
		{
			kept[1] = kept[0];
		}
		s_hSpendKept.SetArray(key, kept, sizeof(kept));
	}
	delete accounts;
}

/** Add each defender's cash drop since the last sample to their spend (a new player starts at 0). */
void ScaleSpend_Sample()
{
	for (int client = 1; client <= MaxClients; client++)
	{
		if (!Mvm_IsHuman(client) || GetClientTeam(client) != view_as<int>(TFTeam_Red))
		{
			continue;
		}
		int userid = GetClientUserId(client);
		int cash = GetEntProp(client, Prop_Send, "m_nCurrency");
		if (s_iSpendUser[client] != userid)
		{
			s_iSpendUser[client] = userid;
			s_iSpendCash[client] = SCALE_NO_CASH;
			ScaleSpend_Load(client);
		}
		if (Fast_BonusDue(client))
		{
			s_iSpendCash[client] = SCALE_NO_CASH; // TF2's count without the bonus: a drop here is no spending
			continue;
		}
		int drop = Scale_Drop(s_iSpendCash[client], cash);
		if (drop > 0)
		{
			s_iSpend[client] = Cash_Sum(s_iSpend[client], drop);
			ScaleSpend_Keep(client);
		}
		s_iSpendCash[client] = cash;
	}
}

/** TF2 saves where the team is: a lost wave goes back to here. */
static void ScaleSpend_Checkpoint()
{
	for (int client = 1; client <= MaxClients; client++)
	{
		s_iSpendWave[client] = s_iSpend[client];
	}
	ScaleSpend_KeptWave(false);
}

/**
 * A refund, a sold upgrade or a class change set the player's cash from `before` to `after`. Only a `full`
 * refund (TF2's own) takes the upgrades out of the checkpoint too. After any other one a lost wave brings the
 * upgrades of the checkpoint back, and the spend with them.
 */
void ScaleSpend_OnRefund(int client, int before, int after, bool full = false)
{
	if (after <= before)
	{
		return;
	}
	if (s_iSpendUser[client] != GetClientUserId(client))
	{
		// Just back, as another class: what they spent before they left is what comes back now.
		s_iSpendUser[client] = GetClientUserId(client);
		s_iSpendCash[client] = SCALE_NO_CASH;
		ScaleSpend_Load(client);
	}
	// Bought since the last sample.
	s_iSpend[client] = Cash_Sum(s_iSpend[client], Scale_Drop(s_iSpendCash[client], before));
	s_iSpend[client] = Scale_SpentAfter(s_iSpend[client], after - before);
	s_iSpendWave[client] = Scale_CheckpointAfter(s_iSpendWave[client], s_iSpend[client], full);
	s_iSpendCash[client] = after;
	ScaleSpend_Keep(client);
}

/** A won wave: TF2 saves its checkpoint, before anything is bought for the next one. */
public void Event_SpendWon(Event event, const char[] name, bool dontBroadcast)
{
	ScaleSpend_Sample();
	ScaleSpend_Checkpoint();
}

/** A failed wave: TF2 puts upgrades and cash back to the checkpoint, so does the spend. A jump sends this too. */
public void Event_SpendFailed(Event event, const char[] name, bool dontBroadcast)
{
	if (CashCarry_Jumping())
	{
		ScaleSpend_Sample();
		ScaleSpend_Checkpoint();
	}
	for (int client = 0; client <= MaxClients; client++)
	{
		s_iSpend[client] = s_iSpendWave[client];
		s_iSpendCash[client] = SCALE_NO_CASH;
	}
	ScaleSpend_KeptWave(true);
}

/** mvm_reset_stats: the mission restarted or changed, or a jump to another wave. */
public void Event_SpendReset(Event event, const char[] name, bool dontBroadcast)
{
	if (!CashCarry_Jumping())
	{
		ScaleSpend_Forget();
	}
}

void ScaleSpend_Forget()
{
	if (s_hSpendKept != null)
	{
		s_hSpendKept.Clear();
	}
	for (int client = 0; client <= MaxClients; client++)
	{
		s_iSpendUser[client] = 0;
		s_iSpend[client] = 0;
		s_iSpendWave[client] = 0;
		s_iSpendCash[client] = SCALE_NO_CASH;
	}
}

/** Cash that went to something else than an upgrade (buffs.sp): the next sample does not count it as spent on one. */
void Scale_NotUpgrade(int client, int amount)
{
	if (s_iSpendCash[client] != SCALE_NO_CASH)
	{
		s_iSpendCash[client] = amount > s_iSpendCash[client] ? SCALE_NO_CASH : s_iSpendCash[client] - amount;
	}
}
