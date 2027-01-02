// titan-consumables: weapons back for a player whose regenerate gave none (#3742). Randomizer
// blocks every weapon TF2 gives and hands out its own at a spawn only, so there the way back
// from a player boss (playerboss.sp) left the player with empty hands until the next life.

#define REARM_WAIT 0.1 // the weapons taken away are really gone by then: Randomizer would hand out the old ones

/** Look in a moment if the player has a weapon, and respawn them where they stand when not. */
stock void Rearm_Soon(int client)
{
	CreateTimer(REARM_WAIT, Timer_Rearm, GetClientUserId(client), TIMER_FLAG_NO_MAPCHANGE);
}

public Action Timer_Rearm(Handle timer, int userid)
{
	int client = GetClientOfUserId(userid);
	if (client != 0 && Rearm_Unarmed(client))
	{
		Rearm_Respawn(client);
	}
	return Plugin_Stop;
}

/** Alive in a team, with no primary, secondary or melee weapon. */
bool Rearm_Unarmed(int client)
{
	if (!IsClientInGame(client) || !IsPlayerAlive(client) || GetClientTeam(client) < 2)
	{
		return false;
	}
	for (int slot = 0; slot <= 2; slot++)
	{
		if (GetPlayerWeaponSlot(client, slot) != -1)
		{
			return false;
		}
	}
	return true;
}

/** A new spawn in the same place: the game mode gives its weapons then. */
void Rearm_Respawn(int client)
{
	float pos[3], angles[3];
	GetClientAbsOrigin(client, pos);
	GetClientEyeAngles(client, angles);
	angles[2] = 0.0;
	bool crouched = Rearm_Crouched(client);
	TF2_RespawnPlayer(client);
	if (IsPlayerAlive(client))
	{
		Rearm_PutBack(client, pos, angles, crouched);
	}
}

bool Rearm_Crouched(int client)
{
	return (GetEntityFlags(client) & FL_DUCKING) != 0;
}

/**
 * Back where the player stood before a respawn, without speed. A spawn is always upright: who crouched
 * goes back crouched, or their head would be in the ceiling of a low place and they could not move
 * (#6912). TF2 lets them stand up by itself as soon as there is room.
 */
void Rearm_PutBack(int client, const float pos[3], const float angles[3], bool crouched)
{
	if (crouched)
	{
		SetEntProp(client, Prop_Send, "m_bDucked", 1);
		SetEntityFlags(client, GetEntityFlags(client) | FL_DUCKING);
	}
	float still[3];
	TeleportEntity(client, pos, angles, still);
}
