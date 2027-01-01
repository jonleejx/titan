// titan-episodes: an episode on hold (titantf/titan#1453; included by ../titan-episodes.sp). titan-mapfetch keeps the list
// and refuses to load such a map, so the rotation must not ask for it.

native bool TitanMapfetch_IsHeld(const char[] map);

public APLRes AskPluginLoad2(Handle myself, bool late, char[] error, int err_max)
{
	MarkNativeAsOptional("TitanMapfetch_IsHeld");
	return APLRes_Success;
}

// False on a server without titan-mapfetch.
bool OnHold(const char[] map)
{
	return GetFeatureStatus(FeatureType_Native, "TitanMapfetch_IsHeld") == FeatureStatus_Available && TitanMapfetch_IsHeld(map);
}
