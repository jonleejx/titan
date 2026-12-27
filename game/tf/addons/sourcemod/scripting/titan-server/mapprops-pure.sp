// titan-server: the lists of mapprops.sp (titantf/titan#3709), tested by tests/test-titan-server-mapprops.sp.

/** Map, Hammer id of the prop, and the model it gets instead ("" takes the prop out). */
static const char MAPPROPS_LIST[][][] =
{
	{ "slender_midas_v5", "1005147", "" },
	{ "slender_badwater_basin_wip", "4129671", "" },
	{ "slender_fright_yard_b1f", "793919", "models/props_well_event/pumpkin_01.mdl" },
};

/** Maps that name the texture freak_fortress_2/alicedoll/pink and do not pack it. */
static const char MAPPROPS_PINK[][] = { "slender_turbine_lz_b6b_fix1", "slender_assault_final" };

/** Whether the list has this map at all, so that other maps are not searched. */
bool MapProps_Listed(const char[] map)
{
	for (int i = 0; i < sizeof(MAPPROPS_LIST); i++)
	{
		if (StrEqual(map, MAPPROPS_LIST[i][0], false))
		{
			return true;
		}
	}
	return false;
}

/** True for a prop whose model is missing; `model` is the one it gets, or "" when it goes. */
bool MapProps_Find(const char[] map, const char[] hammerId, char[] model, int maxlen)
{
	for (int i = 0; i < sizeof(MAPPROPS_LIST); i++)
	{
		if (StrEqual(map, MAPPROPS_LIST[i][0], false) && StrEqual(hammerId, MAPPROPS_LIST[i][1]))
		{
			strcopy(model, maxlen, MAPPROPS_LIST[i][2]);
			return true;
		}
	}
	return false;
}

bool MapProps_NeedsPink(const char[] map)
{
	for (int i = 0; i < sizeof(MAPPROPS_PINK); i++)
	{
		if (StrEqual(map, MAPPROPS_PINK[i], false))
		{
			return true;
		}
	}
	return false;
}
