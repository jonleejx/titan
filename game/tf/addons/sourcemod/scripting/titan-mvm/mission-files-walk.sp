// titan-mvm: the files of a mission players switched to go in the download list during play (mission-files-offer.sp,
// #1690). The mission file, its models and its materials are read for that, and all at once it stopped the server for up
// to 0.2 s. So this looks at a few of them in each frame. The first round counts the files (MissionFiles_Weigh's
// number, remembered), the second one offers them: a mission with many leaves its robot pictures out.

#include <profiler>

/** Milliseconds of a frame after which the rest waits for the next one. */
#define WALK_BUDGET 2.0
/** Lines of a mission file read in one step. */
#define WALK_LINES 40

/** The mission looked at now, "" for none. */
static char s_sWalk[PLATFORM_MAX_PATH];
static bool s_bWalkCount;  // the first round
static int s_iWalkSearch;  // g_iMissionFilesSearch of this round
static int s_iWalkNext;    // the next file of the queue
static int s_iWalkAt;      // the place in it, for a mission file
static int s_iWalkAdded;
static int s_iWalkFrames;
static float s_fWalkLongest;
static Profiler s_WalkClock;

bool MissionWalk_Running()
{
	return s_sWalk[0] != '\0';
}

void MissionWalk_Stop()
{
	s_sWalk[0] = '\0';
}

void MissionWalk_Start(const char[] popfile)
{
	if (s_WalkClock == null)
	{
		s_WalkClock = new Profiler();
	}
	strcopy(s_sWalk, sizeof(s_sWalk), popfile);
	s_iWalkAdded = 0;
	s_iWalkFrames = 0;
	s_fWalkLongest = 0.0;
	s_iWalkSearch = -1;
	RequestFrame(MissionWalk_Frame);
}

static void MissionWalk_Begin()
{
	int files;
	s_bWalkCount = !MissionFiles_Weight(s_sWalk, files);
	g_bMissionFilesBare = files > OFFER_MOST;
	MissionFiles_Reset();
	MissionFiles_QueueMission(s_sWalk);
	s_iWalkSearch = g_iMissionFilesSearch;
	s_iWalkNext = 0;
	s_iWalkAt = 0;
}

static void MissionWalk_Frame()
{
	int table = FindStringTable("downloadables");
	if (!MissionWalk_Running() || table == INVALID_STRING_TABLE)
	{
		MissionWalk_Stop();
		return;
	}
	int before = GetStringTableNumStrings(table);
	float spent;
	bool more = true;
	while (more && spent < WALK_BUDGET)
	{
		s_WalkClock.Start();
		more = MissionWalk_Step();
		s_WalkClock.Stop();
		spent += s_WalkClock.Time * 1000.0;
	}
	s_iWalkAdded += GetStringTableNumStrings(table) - before;
	s_iWalkFrames++;
	if (spent > s_fWalkLongest)
	{
		s_fWalkLongest = spent;
	}
	if (more)
	{
		RequestFrame(MissionWalk_Frame);
		return;
	}
	char popfile[PLATFORM_MAX_PATH];
	strcopy(popfile, sizeof(popfile), s_sWalk);
	MissionWalk_Stop();
	MissionOffer_Added(popfile, s_iWalkAdded, s_iWalkFrames, s_fWalkLongest);
}

/** One file, or a few lines of a mission file; false when the mission is done. */
static bool MissionWalk_Step()
{
	// Another search took the queue (MissionFiles_Weigh): this round starts again.
	if (s_iWalkSearch != g_iMissionFilesSearch)
	{
		MissionWalk_Begin();
		return true;
	}
	if (s_iWalkNext < g_hMissionFilesQueue.Length)
	{
		char entry[PLATFORM_MAX_PATH + 1];
		g_hMissionFilesQueue.GetString(s_iWalkNext, entry, sizeof(entry));
		g_bMissionFilesCount = s_bWalkCount;
		g_bMissionFilesOffer = true;
		bool done = MissionFiles_Process(entry, s_iWalkAt, WALK_LINES);
		g_bMissionFilesCount = false;
		if (done)
		{
			s_iWalkNext++;
			s_iWalkAt = 0;
		}
		return true;
	}
	delete g_hMissionFilesSeen;
	delete g_hMissionFilesQueue;
	if (!s_bWalkCount)
	{
		return false;
	}
	MissionFiles_KeepWeight(s_sWalk, g_iMissionFilesDownloads);
	s_iWalkSearch = -1;
	return true;
}
