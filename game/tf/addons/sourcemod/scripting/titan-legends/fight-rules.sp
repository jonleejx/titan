// titan-legends: no player heals a legend, and its bot fights at full skill (#1208).
// - Heals: TF2 gives a legend none (Medic beams, the Crusader's Crossbow,
//   dispensers, the Amputator, the Concheror, health packs, class regen), on
//   robot and normal servers, so its health only moves by the fight's own rules
//   (SetEntityHealth in spawn.sp, scale.sp, hit-guard.sp). heal-block.sp has the
//   two blocks. The first heal the detour blocks for a legend, and one every 30 s
//   after it, is logged:
//     titan-legends: legend heal blocked id=... amount=24 health=59000
//   Two seconds after each legend comes, a line says if the detour still works
//   and how many of the three attributes it has (#6931):
//     titan-legends: legend heal block check id=... detour=works attributes=3/3
//   "detour=GONE": another extension switched it off. The attributes still hold
//   then, only the legend's own weapons can heal it until the plugin loads again.
// - Skill: a promoted MvM robot kept its popfile skill (often Easy or Normal),
//   so it missed most shots. Every legend bot is set to Expert (VScript
//   SetDifficulty), which prints to the server console:
//     titan-legends: legend bot difficulty=3 (3 = expert)
//   Two seconds in, its weapons' damage attributes (#1083) are logged:
//     titan-legends: legend strength check id=... damage_bonus=2.00/2.00/2.00
//     damage_penalty=1.00/1.00/1.00

#define FIGHT_RULES_HEAL_LOG_SECONDS 30.0

/** GetGameTime() of the last heal-blocked line of each client, 0.0 none. */
static float s_fHealLoggedAt[MAXPLAYERS + 1];

void FightRules_Init()
{
	if (!HealBlock_Init())
	{
		LogError("titan-legends: no CTFPlayer::TakeHealth detour (gamedata tf2.titan.txt): only TF2's attributes keep heals from legends (#1208)");
		return;
	}
	LogMessage("titan-legends: legend heal block on (CTFPlayer::TakeHealth, #1208)");
}

/** TF2 heals `client` by `amount` (heal-block.sp). True: it gets nothing, as it is a legend. */
bool HealBlock_Answer(int client, float amount)
{
	int slot = Legends_SlotOf(client);
	if (slot == -1)
	{
		return false;
	}
	float now = GetGameTime();
	if (s_fHealLoggedAt[client] == 0.0 || now < s_fHealLoggedAt[client]
		|| now - s_fHealLoggedAt[client] >= FIGHT_RULES_HEAL_LOG_SECONDS)
	{
		s_fHealLoggedAt[client] = now;
		LogToGame("titan-legends: legend heal blocked id=%s amount=%.0f health=%d",
			g_Boss[slot].id, amount, GetClientHealth(client));
	}
	return true;
}

/** The legend of `slot` is out on `client` (spawn.sp Spawn_Promote): its bot at Expert, its strength logged. */
void FightRules_Promoted(int client, int slot)
{
	s_fHealLoggedAt[client] = 0.0;
	if (IsFakeClient(client))
	{
		SetVariantString("if (self.IsBotOfType(1337)) { self.SetDifficulty(3); printl(\"titan-legends: legend bot difficulty=\" + self.GetDifficulty() + \" (3 = expert)\"); }");
		AcceptEntityInput(client, "RunScriptCode");
	}
	DataPack pack;
	CreateDataTimer(2.0, FightRules_StrengthCheck, pack, TIMER_FLAG_NO_MAPCHANGE);
	pack.WriteCell(GetClientUserId(client));
	pack.WriteCell(slot);
}

public Action FightRules_StrengthCheck(Handle timer, DataPack pack)
{
	pack.Reset();
	int userid = pack.ReadCell();
	int slot = pack.ReadCell();
	int client = GetClientOfUserId(userid);
	if (client == 0 || Legends_SlotOfUserId(userid) != slot || !IsPlayerAlive(client) || !g_bAttrib)
	{
		return Plugin_Stop;
	}
	char bonus[32], penalty[32];
	for (int i = 0; i < 3; i++)
	{
		int weapon = GetPlayerWeaponSlot(client, i);
		Format(bonus, sizeof(bonus), "%s%s%.2f", bonus, i > 0 ? "/" : "", FightRules_Attribute(weapon, 2));
		Format(penalty, sizeof(penalty), "%s%s%.2f", penalty, i > 0 ? "/" : "", FightRules_Attribute(weapon, 1));
	}
	LogToGame("titan-legends: legend strength check id=%s damage_bonus=%s damage_penalty=%s",
		g_Boss[slot].id, bonus, penalty);
	LogToGame("titan-legends: legend heal block check id=%s detour=%s attributes=%d/%d",
		g_Boss[slot].id, HealBlock_Works(client) ? "works" : "GONE", HealBlock_CountAttributes(client), HEAL_BLOCK_ATTRIBUTES);
	return Plugin_Stop;
}

/** Value of the attribute `index` on `weapon`, 1.0 when it has none (or there is no weapon). */
static float FightRules_Attribute(int weapon, int index)
{
	if (weapon == -1)
	{
		return 1.0;
	}
	Address attribute = TF2Attrib_GetByDefIndex(weapon, index);
	return attribute != Address_Null ? TF2Attrib_GetValue(attribute) : 1.0;
}
