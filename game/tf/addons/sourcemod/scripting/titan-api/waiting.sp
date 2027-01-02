// titan-api: what a player still has in the send queue when they join (#6912).
// Leaving frees the points in flight and the settings that are not sent yet
// (Players_Free); the rows stay in the queue until the website answers. While it
// is down that is long after the map change, and the player saw the progress and
// the settings from before it. Points the website has and holds come back with
// the snapshot: held.sp.

/** At most so many rows of one player, the newest: a row for each 15 seconds of play. */
#define WAITING_ROWS 400

static char s_WaitingPayload[PAYLOAD_BUF];

/** After the stored values were read, before the other plugins hear of them. */
void Waiting_Restore(int client)
{
	DBStatement stmt = Store_Prepare("SELECT seq, type, payload FROM (SELECT seq, type, payload FROM outbox WHERE steamid = ? AND type IN ('counters.delta', 'player.settings.set') ORDER BY seq DESC LIMIT ?) ORDER BY seq");
	if (stmt == null)
	{
		return;
	}
	SQL_BindParamString(stmt, 0, g_sSteamId[client], false);
	SQL_BindParamInt(stmt, 1, WAITING_ROWS);
	int rows = 0;
	if (Store_Exec(stmt))
	{
		char type[32];
		while (SQL_FetchRow(stmt))
		{
			int seq = SQL_FetchInt(stmt, 0);
			SQL_FetchString(stmt, 1, type, sizeof(type));
			SQL_FetchString(stmt, 2, s_WaitingPayload, sizeof(s_WaitingPayload));
			JSONObject payload = JSONObject.FromString(s_WaitingPayload);
			if (payload == null)
			{
				continue;
			}
			if (StrEqual(type, "counters.delta"))
			{
				Waiting_Points(client, seq, payload);
			}
			else
			{
				Waiting_Settings(client, payload);
			}
			delete payload;
			rows++;
		}
	}
	delete stmt;
	if (rows > 0)
	{
		LogMessage("Not sent yet when the player joined: %d rows of points and settings", rows);
	}
}

/** They count as in flight under the row's number, so the row's own answer takes them off again. */
static void Waiting_Points(int client, int seq, JSONObject payload)
{
	if (!payload.HasKey("counters"))
	{
		return;
	}
	JSONArray list = view_as<JSONArray>(payload.Get("counters"));
	JSONObject points = new JSONObject();
	char key[KEY_LEN], flight[16];
	for (int i = 0; i < list.Length; i++)
	{
		JSONObject entry = view_as<JSONObject>(list.Get(i));
		entry.GetString("key", key, sizeof(key));
		points.SetInt(key, entry.GetInt("delta"));
		delete entry;
	}
	delete list;
	IntToString(seq, flight, sizeof(flight));
	Held_Restore(client, flight, points);
	delete points;
}

static void Waiting_Settings(int client, JSONObject payload)
{
	if (!payload.HasKey("patch"))
	{
		return;
	}
	JSONObject patch = view_as<JSONObject>(payload.Get("patch"));
	Players_LaySettings(client, patch);
	delete patch;
}
