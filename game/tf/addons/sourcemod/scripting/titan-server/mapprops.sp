// titan-server: props of a map whose model nobody ever shipped show a big ERROR sign (titantf/titan#3709).
// They are changed before the map's entities exist. The lists are in mapprops-pure.sp.

void MapProps_OnMapInit(const char[] map)
{
	if (!MapProps_Listed(map))
	{
		return;
	}
	char id[16], model[PLATFORM_MAX_PATH];
	int changed = 0;
	for (int i = EntityLump.Length() - 1; i >= 0; i--)
	{
		EntityLumpEntry entry = EntityLump.Get(i);
		bool found = entry.GetNextKey("hammerid", id, sizeof(id)) != -1 && MapProps_Find(map, id, model, sizeof(model));
		if (found && model[0] != '\0')
		{
			int key = entry.FindKey("model");
			if (key != -1)
			{
				entry.Update(key, NULL_STRING, model);
			}
		}
		delete entry;
		if (found)
		{
			changed++;
			if (model[0] == '\0')
			{
				EntityLump.Erase(i);
			}
		}
	}
	LogMessage("Map props: %d on %s had a model that does not exist", changed, map);
}

/** The texture is on FastDL only: the server itself does not need it. */
void MapProps_OnMapStart()
{
	char map[PLATFORM_MAX_PATH];
	GetCurrentMap(map, sizeof(map));
	if (MapProps_NeedsPink(map))
	{
		AddFileToDownloadsTable("materials/freak_fortress_2/alicedoll/pink.vmt");
		AddFileToDownloadsTable("materials/freak_fortress_2/alicedoll/pink.vtf");
	}
}
