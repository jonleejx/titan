// titan-mapfetch: the mapcycle file, and Christmas maps outside their season (titantf/titan#6997;
// included by ../titan-mapfetch.sp).
//
// Outside the Christmas season (titan/common/christmas) the rotation passes over a Christmas map, and
// SourceMod's own map vote and nominations get a list without them. The maps stay on disk and in the
// mapcycle file, and staff can still change to one: no command is refused here.
//
// mapchooser.smx and nominations.smx read the lists that configs/maplists.cfg names for them, in every
// OnConfigsExecuted; both come from the mapcycle. So while the season is off, and only on a server whose
// mapcycle has Christmas maps, data/titan-votemaps.txt is the mapcycle without them, written in
// OnMapStart, which is before that. In the season the file is gone, and SourceMod then takes the
// mapcycle again by itself. Ultimate Mapchooser has its own (umc/include/umc_season.inc).

#define VOTE_LIST "data/titan-votemaps.txt"

static bool s_bSeason;

// ------------------------------------------------------------------ the file

// The mapcycle file (mapcyclefile, written by setup.sh from /etc/titan/mapcycle.txt).
static File OpenCycle()
{
	char file[PLATFORM_MAX_PATH], path[PLATFORM_MAX_PATH];
	ConVar cv = FindConVar("mapcyclefile");
	if (cv != null)
	{
		cv.GetString(file, sizeof(file));
	}
	if (file[0] == '\0' || StrContains(file, "..") != -1)
	{
		strcopy(file, sizeof(file), "mapcycle.txt");
	}
	FormatEx(path, sizeof(path), "cfg/%s", file);
	return OpenFile(path, "r", true);
}

// Its next line without the comment; false at the end.
static bool CycleLine(File f, char[] line, int maxlen)
{
	if (!f.ReadLine(line, maxlen))
	{
		return false;
	}
	int cut = StrContains(line, "//");
	if (cut != -1)
	{
		line[cut] = '\0';
	}
	TrimString(line);
	return true;
}

void LoadCycle()
{
	g_hCycle.Clear();
	char line[256];
	File f = OpenCycle();
	if (f == null)
	{
		return;
	}
	while (CycleLine(f, line, sizeof(line)))
	{
		if (ValidName(line))
		{
			g_hCycle.PushString(line);
		}
	}
	delete f;
}

// ------------------------------------------------------------------ the Christmas season

bool OutOfSeason(const char[] map)
{
	return Titan_IsChristmasMap(map) && !Titan_ChristmasAt(GetTime());
}

void Season_Start()
{
	s_bSeason = Titan_ChristmasAt(GetTime());
	CreateTimer(30.0, Timer_Season, _, TIMER_REPEAT);
}

// The season turned while the map runs: the rotation must not go on to a Christmas map after this one.
public Action Timer_Season(Handle timer)
{
	bool on = Titan_ChristmasAt(GetTime());
	if (on != s_bSeason)
	{
		s_bSeason = on;
		Season_Nextmap();
		Season_VoteList();
	}
	return Plugin_Continue;
}

void Season_MapStart()
{
	s_bSeason = Titan_ChristmasAt(GetTime());
	Season_VoteList();
}

// Only the rotation's own pick: a map that a vote or staff chose stays the next one.
void Season_Nextmap()
{
	char next[MAP_LEN];
	if (g_NextWhy == Why_Rotation && OutOfSeason(g_sNext) && NextInCycle(g_sNext, next, sizeof(next)))
	{
		LogMessage("the Christmas season is off: %s is not the next map", g_sNext);
		SetNextMap(next);
	}
}

static void Season_VoteList()
{
	char path[PLATFORM_MAX_PATH], line[256];
	BuildPath(Path_SM, path, sizeof(path), VOTE_LIST);
	File cycle = OpenCycle();
	if (cycle == null)
	{
		return;
	}
	ArrayList maps = new ArrayList(ByteCountToCells(PLATFORM_MAX_PATH));
	int out;
	while (CycleLine(cycle, line, sizeof(line)))
	{
		if (line[0] != '\0' && !OutOfSeason(line))
		{
			maps.PushString(line);
		}
		else if (line[0] != '\0')
		{
			out++;
		}
	}
	delete cycle;
	if (out > 0 && maps.Length > 0)
	{
		if (WriteVoteList(path, maps) && NameVoteList(path))
		{
			LogMessage("the Christmas season is off: %d Christmas maps are not in the rotation and the votes, %d maps are", out, maps.Length);
		}
	}
	else if (FileExists(path))
	{
		DeleteFile(path);
	}
	delete maps;
}

static bool WriteVoteList(const char[] path, ArrayList maps)
{
	char line[PLATFORM_MAX_PATH];
	File f = OpenFile(path, "w");
	if (f == null)
	{
		LogError("cannot write %s: Christmas maps stay in the map vote", path);
		return false;
	}
	for (int i = 0; i < maps.Length; i++)
	{
		maps.GetString(i, line, sizeof(line));
		f.WriteLine("%s", line);
	}
	delete f;
	return true;
}

// configs/maplists.cfg: "mapchooser" and "nominations" read our list instead of their target, the mapcycle. A list
// that staff named there themselves stays. Line by line and not with KeyValues, which may write "file" as "File":
// SourceMod would not know it. SourceMod reads the file again by itself when it changed.
static bool NameVoteList(const char[] list)
{
	char path[PLATFORM_MAX_PATH], part[PLATFORM_MAX_PATH], line[512], word[64];
	BuildPath(Path_SM, path, sizeof(path), "configs/maplists.cfg");
	FormatEx(part, sizeof(part), "%s.new", path);
	File from = OpenFile(path, "r");
	File to;
	if (from != null)
	{
		to = OpenFile(part, "w");
	}
	if (to == null)
	{
		delete from;
		LogError("cannot change %s: Christmas maps stay in the map vote", path);
		return false;
	}
	bool ours, changed;
	while (from.ReadLine(line, sizeof(line)))
	{
		TrimRight(line);
		BreakString(line, word, sizeof(word));
		if (ours && StrEqual(word, "target"))
		{
			FormatEx(line, sizeof(line), "\t\t\"file\"\t\t\t\"%s\"", list);
			changed = true;
		}
		else if (word[0] != '\0' && StrContains(word, "//") != 0 && StrContains(line, "{") == -1)
		{
			ours = StrEqual(word, "mapchooser") || StrEqual(word, "nominations");
		}
		to.WriteLine("%s", line);
	}
	delete from;
	delete to;
	if (!changed)
	{
		DeleteFile(part);
		return true;
	}
	if (!RenameFile(path, part))
	{
		LogError("cannot change %s: Christmas maps stay in the map vote", path);
		return false;
	}
	LogMessage("%s: the map vote and the nominations read %s while it is there", path, list);
	return true;
}

static void TrimRight(char[] line)
{
	int end = strlen(line);
	while (end > 0 && IsCharSpace(line[end - 1]))
	{
		end--;
	}
	line[end] = '\0';
}
