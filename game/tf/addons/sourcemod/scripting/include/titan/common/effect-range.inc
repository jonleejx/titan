#if defined _titan_common_effect_range_included
  #endinput
#endif
#define _titan_common_effect_range_included

/**
 * A trail is not sent to a player who is far from the one who wears it
 * (titantf/titan#3639): the same distance at which a title goes away. Each one
 * sent is work for the server and for the PC of the player who gets it.
 *
 * Only for an env_spritetrail, which fades by itself. Not for a particle effect:
 * one in three lost trails has sparks that never fade, and those stay in the air
 * for a player who no longer gets the effect (titantf/titan#4448).
 *
 * The distance is read again every half second, once per wearer for all viewers:
 * a SetTransmit hook asks for every effect, every viewer and every snapshot.
 * A Spy's copied trail asks with the Spy as the wearer, so it goes away at the
 * same distance as a real one.
 *
 * Plugins that include this keep their own copy of what was read.
 */

#define TITAN_EFFECT_RANGE       2500.0
#define TITAN_EFFECT_RANGE_KEEP  250.0   // more for one that shows already, so it does not flicker at the edge
#define TITAN_EFFECT_RANGE_EVERY 0.5

static float s_flEffectRangeRead[MAXPLAYERS + 1] = { -TITAN_EFFECT_RANGE_EVERY, ... };
static bool s_bEffectTooFar[MAXPLAYERS + 1][MAXPLAYERS + 1];

/** `squared` is the distance times itself; `wasFar` is the last answer for the same two players. */
stock bool Titan_IsEffectRangeOver(float squared, bool wasFar)
{
	float range = wasFar ? TITAN_EFFECT_RANGE : TITAN_EFFECT_RANGE + TITAN_EFFECT_RANGE_KEEP;
	return squared > range * range;
}

/** Forgets what was read for `owner`: for a test that moves players. */
stock void Titan_ForgetEffectRange(int owner)
{
	s_flEffectRangeRead[owner] = -TITAN_EFFECT_RANGE_EVERY;
}

/**
 * `viewer` is too far from `owner` to get their trail. Never for a player's own
 * trail, nor for SourceTV: a recording has them all.
 */
stock bool Titan_IsEffectTooFar(int owner, int viewer)
{
	if (owner < 1 || owner > MaxClients || viewer < 1 || viewer > MaxClients || owner == viewer)
	{
		return false;
	}
	float now = GetEngineTime();
	if (now - s_flEffectRangeRead[owner] >= TITAN_EFFECT_RANGE_EVERY)
	{
		s_flEffectRangeRead[owner] = now;
		Titan_ReadEffectRange(owner);
	}
	return s_bEffectTooFar[owner][viewer];
}

static stock void Titan_ReadEffectRange(int owner)
{
	float from[3], to[3];
	bool here = IsClientInGame(owner);
	if (here)
	{
		GetClientAbsOrigin(owner, from);
	}
	for (int viewer = 1; viewer <= MaxClients; viewer++)
	{
		if (!here || viewer == owner || !IsClientInGame(viewer) || IsClientSourceTV(viewer) || IsClientReplay(viewer))
		{
			s_bEffectTooFar[owner][viewer] = false;
			continue;
		}
		GetClientAbsOrigin(viewer, to);
		s_bEffectTooFar[owner][viewer] =
			Titan_IsEffectRangeOver(GetVectorDistance(from, to, true), s_bEffectTooFar[owner][viewer]);
	}
}
