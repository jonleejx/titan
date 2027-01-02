// titan-legends: TF2 heals no legend (#1208, #6931). Two blocks, as the first one can be lost while the plugin runs:
// - A detour on CTFPlayer::TakeHealth (gamedata tf2.titan.txt), which every heal of TF2 goes through. The owner of this
//   file answers in HealBlock_Answer. When the sigsegv extension changes its settings (a mission switch), it can switch
//   off every other detour on the function. Then nothing calls us any more, and DHooks does not say so.
//   HealBlock_Works asks for a heal of 0 and sees if it arrives.
// - TF2's own attributes, which no extension can switch off: no health from Medic beams, dispensers and the Amputator,
//   from health packs, or from the Crusader's Crossbow.
// It does not put the detour back: switching one off writes back the code that DHooks found at the start, and the
// extension has changed that code since.

#define HEAL_BLOCK_ATTRIBUTES 3

/** What HealBlock_SetAttributes sets: health from healers, from packs, from Medics (also the Crossbow's bolt). */
static const char s_sHealBlockAttributes[HEAL_BLOCK_ATTRIBUTES][] = {
	"health from healers reduced",
	"health from packs decreased",
	"reduced_healing_from_medics"
};

DynamicDetour g_hHealBlock;
Handle g_hHealBlockAsk;
static bool s_bHealBlockAsking, s_bHealBlockAnswered;

/** Starts the detour. False: no gamedata, or it does not fit. */
bool HealBlock_Init()
{
	GameData conf = new GameData("tf2.titan");
	if (conf == null)
	{
		return false;
	}
	g_hHealBlock = DynamicDetour.FromConf(conf, "CTFPlayer::TakeHealth");
	StartPrepSDKCall(SDKCall_Player);
	if (PrepSDKCall_SetFromConf(conf, SDKConf_Signature, "CTFPlayer::TakeHealth"))
	{
		PrepSDKCall_AddParameter(SDKType_Float, SDKPass_Plain);
		PrepSDKCall_AddParameter(SDKType_PlainOldData, SDKPass_Plain);
		PrepSDKCall_SetReturnInfo(SDKType_PlainOldData, SDKPass_Plain);
		g_hHealBlockAsk = EndPrepSDKCall();
	}
	delete conf;
	if (g_hHealBlock == null || !g_hHealBlock.Enable(Hook_Pre, HealBlock_OnTakeHealth))
	{
		delete g_hHealBlock;
		return false;
	}
	return true;
}

public MRESReturn HealBlock_OnTakeHealth(int client, DHookReturn ret, DHookParam params)
{
	if (s_bHealBlockAsking)
	{
		s_bHealBlockAnswered = true;
		ret.Value = 0;
		return MRES_Supercede;
	}
	if (client < 1 || client > MaxClients || !HealBlock_Answer(client, view_as<float>(params.Get(1))))
	{
		return MRES_Ignored;
	}
	ret.Value = 0;
	return MRES_Supercede;
}

/** Does a heal of `client` still reach the detour? It changes no health: the heal is 0. */
bool HealBlock_Works(int client)
{
	if (g_hHealBlock == null || g_hHealBlockAsk == null)
	{
		return false;
	}
	s_bHealBlockAnswered = false;
	s_bHealBlockAsking = true;
	SDKCall(g_hHealBlockAsk, client, 0.0, 0);
	s_bHealBlockAsking = false;
	return s_bHealBlockAnswered;
}

/** TF2's own block on `client`, until its attributes go. Needs tf2attributes. */
void HealBlock_SetAttributes(int client)
{
	TF2Attrib_SetByName(client, "health from healers reduced", 0.0);
	TF2Attrib_SetByName(client, "health from packs decreased", 0.0);
	TF2Attrib_SetByName(client, "reduced_healing_from_medics", 0.0);
}

/** How many of the attributes of HealBlock_SetAttributes `client` has (all: HEAL_BLOCK_ATTRIBUTES). */
int HealBlock_CountAttributes(int client)
{
	int count = 0;
	for (int i = 0; i < sizeof(s_sHealBlockAttributes); i++)
	{
		char name[32];
		strcopy(name, sizeof(name), s_sHealBlockAttributes[i]);
		Address attribute = TF2Attrib_GetByName(client, name);
		count += attribute != Address_Null && TF2Attrib_GetValue(attribute) == 0.0 ? 1 : 0;
	}
	return count;
}
