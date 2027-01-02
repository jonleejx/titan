// Of upgrade-lists-test.sp (titantf/titan#6866): auto-upgrade for a Soldier who gets two custom weapons for the same slot
// after every kit, the way titan-robotweapons (0.15 s) and titan-legends (0.2 s) give theirs. The upgrades stay on the
// second one. upgrade-lists.sh counts the moves in titan-mvm's log between "two weapons start" and "two weapons stop".

/** The Rocket Launcher with a name, then the Beggar's Bazooka. The bot's own is item 18. */
#define TWO_FIRST 205
#define TWO_SECOND 730
#define TWO_SECONDS 14

native bool TitanMvm_CarryUpgrades(int client, int weapon);

bool g_bTwo;
int g_iTwoGiven;
Handle g_hTwo[2];

/** From OnKit. */
void Two_OnKit(int client)
{
	if (!g_bTwo || client != g_iSoldier)
	{
		return;
	}
	for (int i = 0; i < 2; i++)
	{
		delete g_hTwo[i]; // a newer kit starts the wait again
		g_hTwo[i] = CreateTimer(i == 0 ? 0.15 : 0.2, Two_Give, i, TIMER_FLAG_NO_MAPCHANGE);
	}
}

Action Two_Give(Handle timer, int which)
{
	g_hTwo[which] = null;
	if (!g_bTwo || !Here(g_iSoldier))
	{
		return Plugin_Stop;
	}
	int weapon = CreateEntityByName("tf_weapon_rocketlauncher");
	char netClass[64];
	GetEntityNetClass(weapon, netClass, sizeof(netClass));
	SetEntData(weapon, FindSendPropInfo(netClass, "m_iItemDefinitionIndex"), which == 0 ? TWO_FIRST : TWO_SECOND);
	SetEntData(weapon, FindSendPropInfo(netClass, "m_bInitialized"), 1);
	SetEntData(weapon, FindSendPropInfo(netClass, "m_iEntityLevel"), 100);
	SetEntData(weapon, FindSendPropInfo(netClass, "m_iEntityQuality"), 6);
	SetEntProp(weapon, Prop_Send, "m_bValidatedAttachedEntity", 1);
	DispatchSpawn(weapon);
	TF2_RemoveWeaponSlot(g_iSoldier, 0);
	EquipPlayerWeapon(g_iSoldier, weapon);
	TitanMvm_CarryUpgrades(g_iSoldier, weapon);
	g_iTwoGiven++;
	return Plugin_Stop;
}

void Two_Start()
{
	FakeClientCommand(g_iSoldier, "sm_autoupgrade off");
	Clear(g_iSoldier);
	g_iTwoGiven = 0;
	g_bTwo = true;
	LogMessage("UPTEST two weapons start");
	TF2_RegeneratePlayer(g_iSoldier);
	FakeClientCommand(g_iSoldier, "sm_autoupgrade on");
}

/** Every second. True when it is over. */
bool Two_Tick()
{
	static int seconds;
	SetEntProp(g_iSoldier, Prop_Send, "m_bInUpgradeZone", 1);
	SetCash(g_iSoldier, CASH);
	if (++seconds < TWO_SECONDS)
	{
		if (seconds % 2 == 0)
		{
			TF2_RegeneratePlayer(g_iSoldier); // as a resupply does: auto-upgrade may be done after one batch
		}
		return false;
	}
	seconds = 0;
	return true;
}

/** The last kit can be a moment ago, so Two_Check looks at the weapon when both had the time to come. */
void Two_Stop()
{
	LogMessage("UPTEST two weapons stop");
	FakeClientCommand(g_iSoldier, "sm_autoupgrade off");
}

void Two_Check()
{
	int weapon = Here(g_iSoldier) ? GetPlayerWeaponSlot(g_iSoldier, 0) : -1;
	int item = weapon == -1 ? -1 : GetEntProp(weapon, Prop_Send, "m_iItemDefinitionIndex");
	Check(g_iTwoGiven >= 10 && item == TWO_SECOND, "two custom weapons came for one slot, %d times together, and the second one stays (item %d)", g_iTwoGiven, item);
	g_bTwo = false;
	TF2_RegeneratePlayer(g_iSoldier);
}
