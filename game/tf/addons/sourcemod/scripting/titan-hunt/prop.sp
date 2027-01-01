// titan-hunt: how a card looks in the world, hidden or dropped: a prop without
// collision that the engine turns and floats, and a faint glow that no wall
// lets through.

#define HUNT_SCALE "0.6"           // the cut-outs are as tall as a player
#define HUNT_FLOAT 18.0            // above the floor
#define HUNT_BOB 5.0               // up and down from there
#define HUNT_BOB_SECONDS 1.6
#define HUNT_SPIN 75.0             // degrees a second
#define HUNT_GLOW "224 218 102 110" // the gold of the chat, half seen
#define HUNT_GLOW_IN_VIEW "2"      // tf_glow's Mode: only in view, never through a wall

/** May a card lie on this map now? `mode` is the id of titan-modes, for the log. */
bool Prop_ModeOk(char[] mode, int maxlen)
{
	mode[0] = '\0';
	if (GetFeatureStatus(FeatureType_Native, "TitanMode_GetId") == FeatureStatus_Available)
	{
		TitanMode_GetId(mode, maxlen);
	}
	return Hunt_ModeOk(Titan_IsMvM(), TitanNoPay_Is(), mode);
}

/** The prop of `card` over the floor point `spot`, called `name`. INVALID_ENT_REFERENCE when there is no room. */
int Prop_Make(int card, const float spot[3], const char[] name)
{
	char model[PLATFORM_MAX_PATH];
	if (!Hunt_Model(card, model, sizeof(model)) || !Titan_CanSpawnEntity())
	{
		return INVALID_ENT_REFERENCE;
	}
	PrecacheModel(model, true);
	int prop = CreateEntityByName("prop_dynamic_override");
	if (prop == -1)
	{
		return INVALID_ENT_REFERENCE;
	}
	float at[3], angles[3], turn[3];
	at = spot;
	at[2] += HUNT_FLOAT;
	angles[1] = GetRandomFloat(-180.0, 180.0);
	turn[1] = HUNT_SPIN;
	DispatchKeyValue(prop, "targetname", name);
	DispatchKeyValue(prop, "model", model);
	DispatchKeyValue(prop, "modelscale", HUNT_SCALE);
	DispatchKeyValue(prop, "solid", "0");
	DispatchKeyValue(prop, "disableshadows", "1");
	TeleportEntity(prop, at, angles, NULL_VECTOR);
	if (!DispatchSpawn(prop))
	{
		RemoveEntity(prop);
		return INVALID_ENT_REFERENCE;
	}
	// Turned and moved by the engine (no-clip), smooth on clients.
	SetEntityMoveType(prop, MOVETYPE_NOCLIP);
	SetEntPropVector(prop, Prop_Data, "m_vecAngVelocity", turn);
	return EntIndexToEntRef(prop);
}

/** The glow of the prop called `name`. */
int Prop_Glow(const char[] name)
{
	int glow = CreateEntityByName("tf_glow");
	if (glow == -1)
	{
		return INVALID_ENT_REFERENCE;
	}
	DispatchKeyValue(glow, "target", name);
	DispatchKeyValue(glow, "GlowColor", HUNT_GLOW);
	DispatchKeyValue(glow, "Mode", HUNT_GLOW_IN_VIEW);
	DispatchSpawn(glow);
	AcceptEntityInput(glow, "Enable");
	return EntIndexToEntRef(glow);
}

/** Send the prop to one end of its float, from where it really is, so it never drifts. */
void Prop_Bob(int prop, const float spot[3], bool rising)
{
	float at[3], velocity[3];
	GetEntPropVector(prop, Prop_Data, "m_vecAbsOrigin", at);
	float goal = spot[2] + HUNT_FLOAT + (rising ? HUNT_BOB : -HUNT_BOB);
	velocity[2] = (goal - at[2]) / HUNT_BOB_SECONDS;
	TeleportEntity(prop, NULL_VECTOR, NULL_VECTOR, velocity);
}

void Prop_Remove(int &ref)
{
	int entity = EntRefToEntIndex(ref);
	if (entity != INVALID_ENT_REFERENCE && entity > MaxClients)
	{
		RemoveEntity(entity);
	}
	ref = INVALID_ENT_REFERENCE;
}
