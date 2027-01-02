// titan-mvm: which weapon of a slot has the upgrades when a player got their weapons again, also with two custom
// ones for the same slot (titantf/titan#6866, #1647). Used by autoupgrade-carry.sp, which has the explanation.
//
// After a kit (a spawn, a resupply, a purchase) titan-robotweapons, titan-tf2loadout and titan-legends each give theirs,
// a moment after each other. The last one stays in the player's hands. If each took the upgrades from the one before,
// they would move there and back at every kit, what does not fit one of them would be paid back, and auto-upgrade would
// buy it again. So another custom weapon keeps them until the weapons have settled. Then they go, once, to the one the
// player has. The rules: AutoCarry_From and AutoCarry_Target in autoupgrade-carry-pure.sp.

/**
 * After titan-robotweapons (0.15) and titan-legends (0.2) gave theirs, before the check for swapped weapons (1.0).
 * SourceMod runs timers up to 0.1 late: with 0.3 the timer of an older kit could come between the two (#6866).
 */
#define AUTOCARRY_SETTLE 0.4
/** So long after a kit a custom weapon can be one of several that come: a late frame included. */
#define AUTOCARRY_GIVING 0.6

static float s_fCarryKit[MAXPLAYERS + 1];   // when they last got their own weapons

/** The player got their own weapons: a spawn, a resupply, a custom weapon that broke or was let go of. */
public void AutoCarry_OnInventory(Event event, const char[] name, bool dontBroadcast)
{
	int client = GetClientOfUserId(event.GetInt("userid"));
	if (client > 0 && !Upgrade_IsBot(client) && g_hCarryUsed.Length > 0)
	{
		s_fCarryKit[client] = GetGameTime();
		AutoCarry_Later(client);
	}
}

static void AutoCarry_Later(int client)
{
	CreateTimer(AUTOCARRY_SETTLE, AutoCarry_Settle, GetClientUserId(client), TIMER_FLAG_NO_MAPCHANGE);
}

/** They got their own weapons less than `seconds` ago. The game time starts again with the map. */
static bool AutoCarry_JustGot(int client, float seconds)
{
	float since = GetGameTime() - s_fCarryKit[client];
	return since >= 0.0 && since < seconds;
}

/** They just got their own weapons and a custom one is not back yet: what is bought now would go on their own (#6866). */
bool AutoCarry_Comes(int client)
{
	bool comes = false;
	CarryUsed used;
	for (int i = 0; g_bCarryOn && AutoCarry_JustGot(client, AUTOCARRY_SETTLE) && !comes && i < g_hCarryUsed.Length; i++)
	{
		comes = AutoCarry_Away(client, i, used);
	}
	return comes;
}

/** `used` is a custom weapon of the player and their class that they do not have now. */
static bool AutoCarry_Away(int client, int place, CarryUsed used)
{
	g_hCarryUsed.GetArray(place, used, sizeof(used));
	return used.account == GetSteamAccountID(client) && used.class == view_as<int>(TF2_GetPlayerClass(client)) && AutoCarry_Entity(client, used.item) == -1;
}

/** The custom weapons of the slot that the player has now. */
static ArrayList AutoCarry_InHands(int client, int slot)
{
	ArrayList items = AutoCarry_UsedIn(g_hCarryUsed, GetSteamAccountID(client), view_as<int>(TF2_GetPlayerClass(client)), slot);
	for (int i = items.Length - 1; i >= 0; i--)
	{
		if (AutoCarry_Entity(client, items.Get(i)) == -1)
		{
			items.Erase(i);
		}
	}
	return items;
}

/** The items whose upgrades go onto the custom weapon `item` now that it was given. */
ArrayList AutoCarry_Givers(int client, int slot, int item)
{
	ArrayList has = AutoCarry_InHands(client, slot);
	bool waits;
	ArrayList from = AutoCarry_From(g_hCarryUsed, GetSteamAccountID(client), view_as<int>(TF2_GetPlayerClass(client)), slot, item,
		has, AutoCarry_JustGot(client, AUTOCARRY_GIVING), waits);
	delete has;
	if (waits)
	{
		AutoCarry_Later(client);
	}
	int own = AutoLost_OwnItem(client, slot);
	if (own != -1)
	{
		from.Push(own);
	}
	return from;
}

/**
 * The upgrades of each custom weapon the player does not have any more go to the custom one they have in that slot,
 * else back to their own.
 */
public Action AutoCarry_Settle(Handle timer, any user)
{
	int client = GetClientOfUserId(user);
	if (!AutoCarry_CanPlay(client) || AutoCarry_JustGot(client, AUTOCARRY_SETTLE - 0.02))
	{
		return Plugin_Stop; // after a newer kit the custom weapons are still to come, and it has a timer of its own
	}
	CarryUsed used;
	for (int i = 0; i < g_hCarryUsed.Length; i++)
	{
		if (!AutoCarry_Away(client, i, used))
		{
			continue;
		}
		ArrayList has = AutoCarry_InHands(client, used.slot);
		int to = AutoCarry_Target(has, AutoLost_OwnItem(client, used.slot));
		delete has;
		int weapon = to == -1 || to == used.item ? -1 : AutoCarry_Entity(client, to);
		if (weapon != -1)
		{
			// TF2 has set the upgrades that were on it already, so only the ones that come.
			ArrayList from = new ArrayList();
			from.Push(used.item);
			AutoCarry_Put(client, weapon, used.slot, to, from, false);
			delete from;
		}
	}
	return Plugin_Stop;
}

/* --------------------------------- players -------------------------------- */

/** The station's refund: on the players' team, which is BLU on Attack on Teufort (#4066). */
bool AutoCarry_CanRefund(int client)
{
	return client > 0 && client <= MaxClients && IsClientInGame(client) && !Upgrade_IsBot(client) && Mvm_Playing()
		&& IsPlayerAlive(client) && GetClientTeam(client) == Mvm_HumanTeam();
}

/** Upgrades that follow the weapons: on RED only, as auto-upgrade. */
bool AutoCarry_CanPlay(int client)
{
	return AutoCarry_CanRefund(client) && TF2_GetClientTeam(client) == TFTeam_Red;
}

/** The weapon or worn item with this number that the player has now, -1 for none. */
int AutoCarry_Entity(int client, int item)
{
	int entity;
	for (int i = 0; i < GetEntPropArraySize(client, Prop_Send, "m_hMyWeapons"); i++)
	{
		entity = GetEntPropEnt(client, Prop_Send, "m_hMyWeapons", i);
		if (entity != -1 && (GetEntProp(entity, Prop_Send, "m_iItemDefinitionIndex") & 0xFFFF) == item)
		{
			return entity;
		}
	}
	entity = -1;
	while ((entity = FindEntityByClassname(entity, "tf_wearable*")) != -1)
	{
		if (GetEntPropEnt(entity, Prop_Send, "m_hOwnerEntity") == client && !TitanSkinCopy_Is(entity)
			&& (GetEntProp(entity, Prop_Send, "m_iItemDefinitionIndex") & 0xFFFF) == item)
		{
			return entity;
		}
	}
	return -1;
}
