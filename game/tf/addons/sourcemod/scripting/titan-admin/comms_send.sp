// titan-admin: tells the website about a mute or gag that staff gave or lifted
// here (comms.sp), and what its answer changes on this server.

/** Queue `admin.comms`; 0 minutes lifts it. */
bool Comms_Emit(int client, int kind, int minutes)
{
	char steamId[32], key[48];
	CommsHold hold;
	if (!Admin_CanEmit() || !GetClientAuthId(client, AuthId_SteamID64, steamId, sizeof(steamId))
		|| !Comms_Key(client, kind, key, sizeof(key)) || !Comms_GetHold(key, hold))
	{
		return false;
	}
	JSONObject payload = new JSONObject();
	payload.SetString("kind", kind == COMMS_GAG ? "gag" : "mute");
	payload.SetInt("minutes", minutes);
	payload.SetString("targetSteamId", steamId);
	DataPack pack = new DataPack();
	pack.WriteString(key);
	pack.WriteCell(hold.on);
	pack.WriteCell(hold.end);
	bool queued = TitanAPI_EmitWithCallback(0, TITAN_EV_ADMIN_COMMS, payload, TITAN_EV_ADMIN_COMMS_FLAGS, Comms_OnResult, pack);
	delete payload;
	if (!queued)
	{
		delete pack;
		return false;
	}
	hold.asked = true;
	Comms_SetHold(key, hold);
	return true;
}

/** Accepted: the section decides soon. Anything else: the change stays on this server. */
public void Comms_OnResult(TitanEventStatus status, const char[] eventId, const char[] code, JSONObject result, any data)
{
	if (status == TitanEvent_Retry)
	{
		return; // still queued
	}
	char key[48];
	DataPack pack = view_as<DataPack>(data);
	pack.Reset();
	pack.ReadString(key, sizeof(key));
	bool on = view_as<bool>(pack.ReadCell());
	int end = pack.ReadCell();
	delete pack;
	CommsHold hold;
	// A later change of the same player waits for its own answer.
	if (Comms_GetHold(key, hold) && hold.on == on && hold.end == end)
	{
		hold.asked = false;
		if (status == TitanEvent_Applied || status == TitanEvent_Duplicate)
		{
			hold.sent = Comms_Now();
		}
		Comms_SetHold(key, hold);
	}
}
