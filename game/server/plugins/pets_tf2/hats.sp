// pets_tf2: the hats on a pet (titantf/titan#1998), up to three on each other. They are items: what is in the Pet Hat
// slots (loadout.slots.pethat1 to 3, titan-api), whichever pet is out. The hats are those of titan/minihats.inc, also
// on buildings (buildinghats); where they stand on a pet is "hat" in pets.cfg, or "hat_on" or "hat_bone" for a head that
// moves.
// - They are read with the Pet slot (item.sp) and go on and off the pet that is out.
// - Looks only: nothing hits a hat, and it hides, shows and goes with its pet.
// - Every hat, and the effect of an Unusual one, is an entity more. While edicts are short the effects go first, then
//   the hats on the lowest one, then that one, all before the parts and the pet (#909). They are tried again every few
//   seconds (Timer_Missing).
// - Who is sent an effect is worked out in title.sp, with the pet's own. A copied pet on a disguise has no hats.

#include <titan/minihats-worn>

#define HATS_ROOM   (ACT_ROOM + ACT_ROOM / 2) // free edicts that the second and third hat leave above those of a pet
#define HATS_SHINE  (2 * ACT_ROOM)            // and an effect

// Per player and slot: [client * MINIHAT_LIMIT + n]
static MiniHatWorn s_Worn[(MAXPLAYERS + 1) * MINIHAT_LIMIT];
static int s_Hat[(MAXPLAYERS + 1) * MINIHAT_LIMIT] = { INVALID_ENT_REFERENCE, ... };
static int s_Shine[(MAXPLAYERS + 1) * MINIHAT_LIMIT] = { INVALID_ENT_REFERENCE, ... };
static float s_Over[MAXPLAYERS + 1]; // the top of the hats that are out, units above the pet's origin; 0 = none
static bool s_Told[MAXPLAYERS + 1];  // the log line for these hats was written

/**
 * Runs in a hat whose pet has a bone to follow (#6858): B is the bone, P the place measured from it, F and U the
 * directions of the hat's front and top there. Players interpolate between the places. StudioFrameAdvance puts the
 * bones of the pet where they are now; asked twice in a frame it does nothing, so three hats cost as much as one. Q is
 * the other place and directions of "hat_flip", for while the first ones are upside down. A
 * model without that bone, as that of a hurt owner may be, keeps the place the plugin gave.
 */
static const char FOLLOW[] =
	"function W(v,f,l,u){return f*v.x+l*v.y+u*v.z}"
... "function T(){local p=self.GetMoveParent();if(p==null)return 1;if(NetProps.GetPropInt(p,\"m_fEffects\")&32)return 0.3;"
... "local b=p.LookupBone(B);if(b<0)return 1;p.StudioFrameAdvance();"
... "local a=p.GetBoneAngles(b),f=a.Forward(),u=a.Up(),l=u.Cross(f);"
... "local o=P,g=F,h=U,d=57.29578;if(Q&&W(U,f,l,u).z<0){o=Q[0];g=Q[1];h=Q[2]}"
... "local n=W(g,f,l,u),t=W(h,f,l,u),m=t.Cross(n);self.SetAbsOrigin(p.GetBoneOrigin(b)+W(o,f,l,u));"
... "self.SetAbsAngles(QAngle(-atan2(n.z,sqrt(n.x*n.x+n.y*n.y))*d,atan2(n.y,n.x)*d,atan2(m.z,t.z)*d));"
... "NetProps.SetPropFloat(self,\"m_flSimulationTime\",Time());return 0.05}";

/** A new connection. */
void Hats_Reset(int client)
{
	MiniHatWorn none;
	for (int n = 0; n < MINIHAT_LIMIT; n++)
		s_Worn[client * MINIHAT_LIMIT + n] = none;
	s_Told[client] = false;
}

/** Item_Read: what is in the slots now. True when that changed; the old hats are off then. */
bool Hats_Read(int client)
{
	bool changed = false;
	for (int n = 0; n < MINIHAT_LIMIT; n++)
		changed = MiniHat_Read(client, "pethat", n + 1, s_Worn[client * MINIHAT_LIMIT + n]) || changed;
	if (changed)
	{
		Hats_Remove(client);
		s_Told[client] = false;
	}
	return changed;
}

/** Puts on the player's own pet the hats and effects it should have and has not, while the server has room. */
void Hats_Keep(int client)
{
	int pet = PetEntity(client), type = PetType(client);
	if (pet == -1 || type == 0 || g_Pet[type].hat[3] <= 0.0 || Copy_Type(client) != 0 || PetIsHidden(client))
		return;
	int reserve = g_MvM ? PET_RESERVE_MVM : PET_RESERVE, out = 0, shining = 0;
	float top, width = g_Pet[type].hat[3] * Scale(client, type);
	char names[96];
	for (int n = 0; n < MINIHAT_LIMIT; n++)
	{
		int slot = client * MINIHAT_LIMIT + n, row = s_Worn[slot].hat - 1;
		if (row < 0)
			continue;
		float size, origin[3];
		MiniHat_Place(row, width, top, size, origin);
		int hat = MiniHat_Entity(s_Hat[slot]);
		if (hat == -1)
		{
			hat = FreeEdicts() > reserve + (out == 0 ? ACT_ROOM : HATS_ROOM)
				? MiniHat_Make(row, size, GetClientTeam(client) == view_as<int>(TFTeam_Blue), "tf2_pet_hat") : -1;
			if (hat == -1)
				break;
			UsedEdict();
			Put(client, pet, type, hat, origin);
			LowPerf_Hook(client, hat);
			s_Hat[slot] = EntIndexToEntRef(hat);
		}
		if (s_Worn[slot].unusual != UNUSUAL_NONE && MiniHat_Entity(s_Shine[slot]) == -1 && !Glow_Paused()
			&& FreeEdicts() > reserve + HATS_SHINE)
		{
			int effect = MiniHat_Shine(hat, size, s_Worn[slot], Floor(client, type) - Stand(client, type) - origin[2]);
			if (effect != -1)
			{
				UsedEdict();
				Title_Hook(effect, client);
				s_Shine[slot] = EntIndexToEntRef(effect);
			}
		}
		if (MiniHat_Entity(s_Shine[slot]) != -1)
			shining++;
		char slug[24];
		MiniHat_Slug(row, slug, sizeof slug);
		Format(names, sizeof names, "%s%s%s", names, out == 0 ? "" : ", ", slug);
		out++;
	}
	Measure(client, type);
	if (out == 0 || s_Told[client])
		return;
	s_Told[client] = true;
	LogMessage("[pets] hats: %N, %d hat%s on %s (%s), %d with an effect", client, out, out == 1 ? "" : "s", g_Pet[type].name, names, shining);
}

static float Scale(int client, int type)
{
	float scale = Pet_Scale(client, type);
	return scale > 0.0 ? scale : 1.0;
}

/** How high the hats begin above the origin of the pet. */
static float Stand(int client, int type)
{
	return g_Pet[type].hat[2] * Scale(client, type);
}

/** How low the effect of a hat may be above that origin: not under the floor, on which the feet of the pet are. */
static float Floor(int client, int type)
{
	float lift = Pet_Lift(client, type);
	return EFFECT_LOW + g_Pet[type].feet[2] * Scale(client, type) + (lift < 0.0 ? -lift : 0.0);
}

/** Puts a hat on the head of the pet, `origin` (MiniHat_Place) from the middle of its stand. */
static void Put(int client, int pet, int type, int hat, const float origin[3])
{
	// The model for a hurt owner, or a Mini-Me of another class, may not have the head of the first one.
	bool on = g_Pet[type].hatOn[0] != '\0' && LookupEntityAttachment(pet, g_Pet[type].hatOn) > 0;
	bool bone = g_Pet[type].hatBone[0] != '\0';
	float at[3], angles[3], pos[3], scale = Scale(client, type);
	for (int i = 0; i < 3; i++)
	{
		at[i] = (on ? g_Pet[type].hatOnAt[i] : g_Pet[type].hat[i]) * scale;
		angles[i] = on ? g_Pet[type].hatOnTurn[i] : 0.0;
	}
	if (!on)
		angles[1] = g_Pet[type].hatTurn;
	MiniHat_Turn(at, angles, origin, pos);
	MiniHat_Put(hat, pet, on ? g_Pet[type].hatOn : "", pos, angles);
	if (bone)
		Follow(type, hat, origin, scale);
}

/** From now on the hat goes where the bone of the pet's head goes. */
static void Follow(int type, int hat, const float origin[3], float scale)
{
	char place[160], flip[160] = "null", code[480];
	FromBone(g_Pet[type].hatOnAt, g_Pet[type].hatOnTurn, origin, scale, "P<-%s;F<-%s;U<-%s", place, sizeof place);
	if (g_Pet[type].hatFlip[6] != 0.0)
	{
		float at[3], turn[3];
		for (int i = 0; i < 3; i++)
		{
			at[i] = g_Pet[type].hatFlip[i];
			turn[i] = g_Pet[type].hatFlip[3 + i];
		}
		FromBone(at, turn, origin, scale, "[%s,%s,%s]", flip, sizeof flip);
	}
	SetVariantString(FOLLOW);
	AcceptEntityInput(hat, "RunScriptCode");
	FormatEx(code, sizeof code, "B<-\"%s\";%s;Q<-%s;AddThinkToEnt(self,\"T\");T()", g_Pet[type].hatBone, place, flip);
	SetVariantString(code);
	AcceptEntityInput(hat, "RunScriptCode");
}

/** Where a hat stands from a bone, and the directions of its front and top, as three vectors of the script. */
static void FromBone(const float from[3], const float turn[3], const float origin[3], float scale, const char[] form, char[] text, int size)
{
	float at[3], pos[3], ahead[3], up[3];
	char v[3][48];
	for (int i = 0; i < 3; i++)
		at[i] = from[i] * scale;
	MiniHat_Turn(at, turn, origin, pos);
	GetAngleVectors(turn, ahead, NULL_VECTOR, up);
	FormatEx(v[0], sizeof v[], "Vector(%.3f,%.3f,%.3f)", pos[0], pos[1], pos[2]);
	FormatEx(v[1], sizeof v[], "Vector(%.4f,%.4f,%.4f)", ahead[0], ahead[1], ahead[2]);
	FormatEx(v[2], sizeof v[], "Vector(%.4f,%.4f,%.4f)", up[0], up[1], up[2]);
	FormatEx(text, size, form, v[0], v[1], v[2]);
}

/** The hats go to `pet`: the entity that takes the place of the old one (walk.sp), or the same one with another model. */
void Hats_Move(int client, int pet)
{
	int type = PetType(client);
	if (type == 0)
		return;
	float top, width = g_Pet[type].hat[3] * Scale(client, type);
	for (int n = 0; n < MINIHAT_LIMIT; n++)
	{
		int slot = client * MINIHAT_LIMIT + n;
		if (s_Worn[slot].hat == 0)
			continue;
		float size, origin[3];
		MiniHat_Place(s_Worn[slot].hat - 1, width, top, size, origin);
		int hat = MiniHat_Entity(s_Hat[slot]);
		if (hat != -1)
			Put(client, pet, type, hat, origin);
	}
}

/** How high the hats that are out reach, for the title over them. */
static void Measure(int client, int type)
{
	float top, width = g_Pet[type].hat[3] * Scale(client, type);
	s_Over[client] = 0.0;
	for (int n = 0; n < MINIHAT_LIMIT; n++)
	{
		int slot = client * MINIHAT_LIMIT + n;
		if (s_Worn[slot].hat == 0 || MiniHat_Entity(s_Hat[slot]) == -1)
			continue;
		float size, origin[3];
		MiniHat_Place(s_Worn[slot].hat - 1, width, top, size, origin);
		s_Over[client] = Stand(client, type) + top;
	}
}

float Hats_Over(int client)
{
	return s_Over[client];
}

/** Whether a hat of the player's pet has an effect; the game may have set again who is sent it. */
bool Hats_Shining(int client)
{
	bool shining = false;
	for (int n = 0; n < MINIHAT_LIMIT; n++)
	{
		int effect = MiniHat_Entity(s_Shine[client * MINIHAT_LIMIT + n]);
		if (effect == -1)
			continue;
		Titan_LetHookDecide(effect);
		shining = true;
	}
	return shining;
}

/** Ends the effects of the hats and makes them again when they may have one now (glow.sp). */
void Hats_Renew(int client)
{
	bool shining = false;
	for (int n = 0; n < MINIHAT_LIMIT; n++)
	{
		int slot = client * MINIHAT_LIMIT + n;
		if (MiniHat_Entity(s_Shine[slot]) == -1)
			continue;
		MiniHat_Dim(s_Shine[slot]);
		shining = true;
	}
	if (shining)
		Hats_Keep(client);
}

/** PetHide. */
void Hats_Hide(int client, bool hide)
{
	for (int n = 0; n < MINIHAT_LIMIT; n++)
		MiniHat_Show(s_Hat[client * MINIHAT_LIMIT + n], s_Shine[client * MINIHAT_LIMIT + n], !hide);
	if (!hide)
		Hats_Keep(client);
}

/** Takes the hats from the `from`th slot on off; `from` 0 is every hat. */
void Hats_Remove(int client, int from = 0)
{
	for (int n = from; n < MINIHAT_LIMIT; n++)
	{
		MiniHat_Dim(s_Shine[client * MINIHAT_LIMIT + n]);
		MiniHat_Remove(s_Hat[client * MINIHAT_LIMIT + n]);
	}
	s_Over[client] = 0.0;
	if (from > 0 && PetType(client) > 0)
		Measure(client, PetType(client));
}

/** The hats are gone with the pet or the map. */
void Hats_Forget(int client)
{
	for (int n = 0; n < MINIHAT_LIMIT; n++)
	{
		s_Hat[client * MINIHAT_LIMIT + n] = INVALID_ENT_REFERENCE;
		s_Shine[client * MINIHAT_LIMIT + n] = INVALID_ENT_REFERENCE;
	}
	s_Over[client] = 0.0;
}

/** Acts_DropIfLow: `room` free edicts above those at which pets go. */
void Hats_DropIfLow(int room)
{
	if (room > HATS_SHINE)
		return;
	for (int i = 1; i <= MaxClients; i++)
	{
		if (room <= HATS_ROOM)
			Hats_Remove(i, room <= ACT_ROOM ? 0 : Lowest(i) + 1);
		for (int n = 0; n < MINIHAT_LIMIT; n++)
			MiniHat_Remove(s_Shine[i * MINIHAT_LIMIT + n]);
	}
}

/** The slot of the hat that stands on the pet itself. */
static int Lowest(int client)
{
	int n = 0;
	while (n < MINIHAT_LIMIT - 1 && s_Worn[client * MINIHAT_LIMIT + n].hat == 0)
		n++;
	return n;
}

/** LowPerf_HookAll. */
void Hats_LowPerf(int client)
{
	for (int n = 0; n < MINIHAT_LIMIT; n++)
		LowPerf_HookRef(client, s_Hat[client * MINIHAT_LIMIT + n]);
}
