// titan-admin: a mute, gag or silence for a whole group of players, such as
// `sm_mute @all`. It stays on this server, in a list apart from the mutes of
// one player (comms.sp), so that lifting one never lifts the other. Here is also
// what makes a command one for a group, and what its staff member is told.

/** The kinds, also for comms.sp, which comes after this file. */
#define COMMS_GAG 0
#define COMMS_MUTE 1
#define COMMS_KINDS 2
/** The file of s_hEnds. */
#define COMMS_GROUP_FILE "comms-group"

static StringMap s_hEnds; // "<kind>:<SteamID64>" → { unix time of the end }
static bool s_bUnsaved;   // s_hEnds is newer than its file

static bool s_bTold;   // the staff member of the command that runs now was told
static int s_iMinutes; // the length it gave, 0 = it lifts
static bool s_bKept;   // it lifts, but somebody has a mute of their own

void CommsGroup_Load()
{
	delete s_hEnds;
	s_hEnds = new StringMap();
	HoldFile_Load(s_hEnds, COMMS_GROUP_FILE, 1, 0);
}

void CommsGroup_Save()
{
	if (s_bUnsaved)
	{
		s_bUnsaved = false;
		HoldFile_Save(s_hEnds, COMMS_GROUP_FILE, 1, 0);
	}
}

/** When the group's mute of this player ends, 0 = there is none. */
int CommsGroup_End(const char[] key, int now)
{
	int end[1];
	if (!s_hEnds.GetArray(key, end, sizeof(end)))
	{
		return 0;
	}
	if (end[0] <= now)
	{
		CommsGroup_Lift(key);
		return 0;
	}
	return end[0];
}

/** A shorter one does not end a longer one early. */
void CommsGroup_Hold(const char[] key, int until)
{
	int end[1];
	if (!s_hEnds.GetArray(key, end, sizeof(end)) || end[0] < until)
	{
		end[0] = until;
		s_hEnds.SetArray(key, end, sizeof(end));
		s_bUnsaved = true;
	}
}

void CommsGroup_Lift(const char[] key)
{
	if (s_hEnds.Remove(key))
	{
		s_bUnsaved = true;
	}
}

/** Staff run `command`. Lifted for everybody: also for who left, or they come back muted. */
void CommsGroup_OnCommand(const char[] command)
{
	char target[MAX_TARGET_LENGTH];
	GetCmdArg(1, target, sizeof(target));
	if (!StrEqual(target, "@all") && !StrEqual(target, "@humans"))
	{
		return;
	}
	bool both = StrEqual(command, "sm_unsilence", false);
	if (both || StrEqual(command, "sm_ungag", false))
	{
		CommsGroup_LiftAll('0' + COMMS_GAG);
	}
	if (both || StrEqual(command, "sm_unmute", false))
	{
		CommsGroup_LiftAll('0' + COMMS_MUTE);
	}
}

/** Every key that begins with the digit of a kind. */
void CommsGroup_LiftAll(int kind)
{
	char key[48];
	StringMapSnapshot keys = s_hEnds.Snapshot();
	for (int i = 0; i < keys.Length; i++)
	{
		keys.GetKey(i, key, sizeof(key));
		if (key[0] == kind)
		{
			CommsGroup_Lift(key);
		}
	}
	delete keys;
}

/** A command begins. True when its first argument names a group: @all, @red, but not @me or @aim. */
bool CommsGroup_Begin(int client, int argc)
{
	s_bTold = false;
	s_iMinutes = 0;
	s_bKept = false;
	char target[MAX_TARGET_LENGTH], name[MAX_TARGET_LENGTH];
	if (argc > 0)
	{
		GetCmdArg(1, target, sizeof(target));
	}
	if (target[0] != '@')
	{
		return false;
	}
	int targets[MAXPLAYERS];
	bool translated;
	int count = ProcessTargetString(target, client, targets, sizeof(targets), 0, name, sizeof(name), translated);
	return count > 1 || (count == 1 && translated);
}

void CommsGroup_Muted(int minutes)
{
	s_iMinutes = minutes;
}

void CommsGroup_Kept()
{
	s_bKept = true;
}

/** Once per command: how long it lasts, or that somebody's own mute stays. */
void CommsGroup_Tell(int staff)
{
	if (s_bTold || (s_iMinutes == 0 && !s_bKept))
	{
		return;
	}
	s_bTold = true;
	if (s_iMinutes > 0)
	{
		PrintToChat(staff, "%sThis lasts %d min on this server. For another length, type the minutes after the name.", TITAN_CHAT_TAG, s_iMinutes);
		return;
	}
	PrintToChat(staff, "%sA player who was muted or gagged on their own stays so. Use their name to lift it.", TITAN_CHAT_TAG);
}
