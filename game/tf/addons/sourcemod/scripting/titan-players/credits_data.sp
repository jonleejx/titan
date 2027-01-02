// titan-players: the people of !credits (credits.sp, #6998). Written by
// `bun scripts/contributors/write.ts` from packages/contracts/src/contributors.ts:
// change that list, not this file.

const char g_sCreditNames[][] =
{
	"Sike",
	"Jun",
	"Lecubon",
	"davidturner122",
	"Roon",
	"fk456",
	"Realswitzer",
	"maxijabase",
	"Kenzzer",
	"Blueberryy",
	"TariQMah",
	"leeroytm",
	"thispirateship",
	"XioanAskari",
	"Art, maps and sounds"
};

/** What each of them worked on, for the server console. */
const char g_sCreditAreas[][] =
{
	"Freak Fortress",
	"Game servers, Freak Fortress, Bowling, Weapon Multipliers, Website, Ideas",
	"Weapon Multipliers, Multi-Mod, Mann vs. Machine",
	"Weapon Multipliers",
	"Machine Attacks, Game servers",
	"Machine Attacks",
	"Machine Attacks",
	"Server Refresh",
	"Class Warfare",
	"Bowling",
	"Website",
	"Game servers",
	"Machine Attacks",
	"Ideas",
	"AstralFaif, myst, redmyclan, hamn, Sretzo and Brad, JohnsonBrandEditing, insanity54, Hoggington, joseppujol, Exewin, Blankened, Artmasterrich, starkvind, csaszi"
};

/** Whose page each of g_sCreditPages is. */
const int g_iCreditPageOf[] =
{
	0,
	0,
	1,
	1,
	1,
	2,
	3,
	4,
	5,
	6,
	7,
	8,
	9,
	10,
	11,
	12,
	13,
	14,
	14
};

const char g_sCreditPages[][] =
{
	"Freak Fortress:\n- First balance of the x10 weapons, after a\nplaytest\n- Second round of weapon balance\n- Ullapool Caber, a stronger Epic Scout, and\nmore weapons and bosses after a playtest\n- Health and rage of the bosses, Saxton\nHale's damage and twelve weapons\n- Market Gardener, Conniver's Kunai, Sticky\nJumper and more weapons and bosses",
	"Freak Fortress:\n- Ideas that were built: sniper rifles\noutline the boss, the Disciplinary Action\ngives crits, a stab with the Kunai gives\nhealth",
	"Game servers:\n- The !help menu with seven pages\n- Instant achievements and strange farming\non the idle server\n- The list of x1000 server commands\n- Three more maps and room for Bowling on\nthe idle server\nFreak Fortress:\n- Weapon values for the Spy, the Medic and\nthe Soldier\nBowling:\n- Easier strikes\nWeapon Multipliers:\n- Started the list of weapon suggestions",
	"Game servers:\n- Found faults that are fixed now: loot\nnobody could pick up, Legends that could not\nattack, models that made players invisible\nand more\nWebsite:\n- Found faults that are fixed now: missing\nitems in the shop, tags, countries and guild\nprogress",
	"Ideas:\n- Ideas that were built: more room on the\nPhoto Wall, Donor and Backer medals, more\nfor the idle server and guild quests",
	"Weapon Multipliers:\n- The weapon strength list, and weapon\nsuggestions\nMulti-Mod:\n- Asked for a test of every mode on every\nmap, which found faults that are fixed now\nMann vs. Machine:\n- Found that the voted next map was not\nplayed",
	"Weapon Multipliers:\n- Weapon suggestions, the Amputator among\nthem",
	"Machine Attacks:\n- Better English for the whole story\nGame servers:\n- More chat sounds",
	"Machine Attacks:\n- Better English for Episodes 7, 11, 12,\n12b, 13, 16 and 16b",
	"Machine Attacks:\n- A fix for the text of Episode 2",
	"Server Refresh:\n- A wait between restarts, and a list of the\nplanned ones",
	"Class Warfare:\n- Cleaned up the code of Class Warfare Arena",
	"Bowling:\n- Asked for translations, which are in now",
	"Website:\n- Dates of news that move along. The same\nchange had reached the site first",
	"Game servers:\n- Found faults in !call, mystery boxes and\nMachine Attacks, and asked for a rule on\nvotes",
	"Machine Attacks:\n- Found that the Hitman's Heatmaker crashed\nthe server",
	"Ideas:\n- Asked for the Upgrade Station's music as a\ndispenser theme",
	"The Source Filmmaker scenes of the Titan EX\ncards, the jigsaws and the Main Menu\nBackgrounds:\n- AstralFaif\nBrought the Main Menu Backgrounds into TF2:\n- myst\nMachine Attacks:\n- redmyclan\nThe New Version of every Machine Attacks\nmap:\n- hamn\nThe bowling alley map:\n- Sretzo and Brad",
	"The screams of the Reversed Death Cry:\n- JohnsonBrandEditing, insanity54,\nHoggington, joseppujol, Exewin, Blankened,\nArtmasterrich, starkvind, csaszi"
};
