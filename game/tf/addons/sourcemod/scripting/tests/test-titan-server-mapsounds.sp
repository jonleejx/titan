// Tests of titan-server/mapsounds-pure.sp (#5370, #5371): which sounds of a map get another name.
#pragma semicolon 1
#pragma newdecls required

#include <sourcemod>

#include "harness.sp"
#include "../titan-server/mapsounds-pure.sp"

public Plugin myinfo =
{
	name = "Titan tests: titan-server map sounds",
	author = "Titan",
	description = "SourceMod tests of titan-server/mapsounds-pure.sp",
	version = "1.0.0",
	url = "https://titan.tf"
};

public void OnPluginStart()
{
	Tests_Begin("titan-server-mapsounds");
	Tests_Run("MapSounds_Find gives a sound of the game", Test_Find);
	Tests_Run("MapSounds_Voice names the mp3 of a voice line", Test_Voice);
	Tests_End();
}

void Test_Find()
{
	char other[PLATFORM_MAX_PATH] = "x";
	AssertTrue("missing sound", MapSounds_Find("slender_egyptmansion_a3", "slender/zombi_ambience10.wav", other, sizeof(other)));
	AssertTrue("the game's music", StrEqual(other, "music/hl2_song29.mp3"));
	AssertFalse("another map", MapSounds_Find("slender_forest", "slender/zombi_ambience10.wav", other, sizeof(other)));
	AssertFalse("another sound", MapSounds_Find("slender_egyptmansion_a3", "slender/intro.mp3", other, sizeof(other)));
}

void Test_Voice()
{
	char mp3[PLATFORM_MAX_PATH], tiny[8];
	AssertTrue("voice line", MapSounds_Voice("vo/announcer_begins_2sec.wav", mp3, sizeof(mp3)));
	AssertTrue("its mp3", StrEqual(mp3, "vo/announcer_begins_2sec.mp3"));
	AssertFalse("an mp3 stays", MapSounds_Voice("vo/announcer_begins_2sec.mp3", mp3, sizeof(mp3)));
	AssertFalse("no voice line", MapSounds_Voice("ambient/thunder2.wav", mp3, sizeof(mp3)));
	AssertFalse("no name", MapSounds_Voice("vo/", mp3, sizeof(mp3)));
	AssertFalse("empty", MapSounds_Voice("", mp3, sizeof(mp3)));
	AssertFalse("no room", MapSounds_Voice("vo/announcer_begins_2sec.wav", tiny, sizeof(tiny)));
}
