// spy-disguise-test.sp: who gets the skin of a player, and who the class model instead (titantf/titan#2074).

void Viewer_Commands()
{
	RegServerCmd("dsg_files", Command_Files);
	RegServerCmd("dsg_sees", Command_Sees);
	RegServerCmd("dsg_offer", Command_Offer);
	RegServerCmd("dsg_merged", Command_Merged);
}

/** dsg_offer <model> 0|1: this map has the model in its downloads, or not. Bots have no launcher: then nobody here has it. */
Action Command_Offer(int args)
{
	char model[PLATFORM_MAX_PATH];
	GetCmdArg(1, model, sizeof(model));
	Call_StartFunction(PluginOf(4), Find(4, "Test_Offer"));
	Call_PushString(model);
	Call_PushCell(GetCmdArgInt(2) != 0);
	Call_Finish();
	return Plugin_Handled;
}

/** Players' PCs draw this on the bones of its parent: the engine's IsFollowingEntity, and nothing less (titantf/titan#1671). */
bool OnBones(int entity)
{
	return (GetEntProp(entity, Prop_Send, "m_fEffects") & 1) != 0 && GetEntityMoveType(entity) == MOVETYPE_NONE
		&& GetEntPropEnt(entity, Prop_Send, "moveparent") > 0;
}

/** dsg_merged <who> <name>: everything that is meant to be on their bones is on them. */
Action Command_Merged(int args)
{
	int who = Who(1), good = 0, bad = 0;
	char name[64], class[64], wrong[64];
	GetCmdArg(2, name, sizeof(name));
	for (int entity = MaxClients + 1; entity < GetMaxEntities(); entity++)
	{
		if (!IsValidEntity(entity) || !HasEntProp(entity, Prop_Send, "moveparent") || !HasEntProp(entity, Prop_Send, "m_fEffects")
			|| GetEntPropEnt(entity, Prop_Send, "moveparent") != g_iBot[who] || (GetEntProp(entity, Prop_Send, "m_fEffects") & 1) == 0)
		{
			continue;
		}
		if (OnBones(entity))
		{
			good++;
			continue;
		}
		bad++;
		GetEntityClassname(entity, class, sizeof(class));
		FormatEx(wrong, sizeof(wrong), ", a %s with move type %d", class, GetEntityMoveType(entity));
	}
	Judge(good > 0 && bad == 0, "%s: %d things on the bones of the %s, %d beside them%s", name, good, g_sWho[who], bad, wrong);
	return Plugin_Handled;
}

/** The model a worn item shows instead of its own. */
void ShownModel(int wearable, char[] model, int size)
{
	int table = FindStringTable("modelprecache"), index = GetEntProp(wearable, Prop_Send, "m_nModelIndexOverrides", _, 0);
	if (index > 0 && index < GetStringTableNumStrings(table))
	{
		ReadStringTable(table, index, model, size);
	}
}

/** dsg_files <who> 0|1: their game has our files, or not. */
Action Command_Files(int args)
{
	Function set = Find(4, "Test_Files");
	if (set == INVALID_FUNCTION)
	{
		Judge(false, "titan-cosmetics does not run");
		return Plugin_Handled;
	}
	Call_StartFunction(PluginOf(4), set);
	Call_PushCell(g_iBot[Who(1)]);
	Call_PushCell(GetCmdArgInt(2) != 0);
	Call_Finish();
	return Plugin_Handled;
}

/**
 * dsg_sees <who> <viewer> skin|stand|nostand|plain|bare <name>: what the engine sends to the viewer. skin: the skin and not
 * the class model that stands in for it. stand: that class model, on the player's bones, and not the skin. nostand: no class model, whatever
 * else. plain: neither is there, and the body itself shows. bare: the body itself, and not the tail that is on it.
 */
Action Command_Sees(int args)
{
	int who = Who(1), viewer = Who(2), skin = -1, stand = -1;
	char what[16], name[64], model[PLATFORM_MAX_PATH];
	GetCmdArg(3, what, sizeof(what));
	GetCmdArg(4, name, sizeof(name));
	Call_StartFunction(PluginOf(4), Find(4, "Test_Skin"));
	Call_PushCell(g_iBot[who]);
	Call_PushCellRef(skin);
	Call_PushCellRef(stand);
	Call_Finish();
	bool hidden = GetEntProp(g_iBot[who], Prop_Send, "m_nRenderFX") == FX_HIDDEN;
	bool getsSkin = InSnapshot(viewer, skin), getsStand = InSnapshot(viewer, stand), good;
	if (stand > MaxClients)
	{
		ShownModel(stand, model, sizeof(model));
	}
	if (StrEqual(what, "skin"))
	{
		good = getsSkin && !getsStand;
	}
	else if (StrEqual(what, "stand"))
	{
		good = hidden && getsStand && !getsSkin && StrEqual(model, "models/player/soldier.mdl") && OnBones(stand)
			&& GetEntPropEnt(stand, Prop_Send, "moveparent") == g_iBot[who];
	}
	else if (StrEqual(what, "nostand"))
	{
		good = !getsStand;
	}
	else if (StrEqual(what, "bare"))
	{
		good = !hidden && skin > MaxClients && !getsSkin && !getsStand;
	}
	else
	{
		good = !hidden && skin <= MaxClients && stand <= MaxClients;
	}
	Judge(good, "%s: the %s sees %s of the %s (skin %d sent %d, class model %d \"%s\" sent %d, body hidden %d)", name, g_sWho[viewer], what,
		g_sWho[who], skin, getsSkin, stand, model, getsStand, hidden);
	return Plugin_Handled;
}
