// titan-server: the lists of mapprops.sp (titantf/titan#3709), tested by tests/test-titan-server-mapprops.sp.

/** Map, Hammer id of the prop, and the model it gets instead ("" takes the prop out). */
static const char MAPPROPS_LIST[][][] =
{
	{ "slender_midas_v5", "1005147", "" },
	{ "slender_badwater_basin_wip", "4129671", "" },
	{ "slender_fright_yard_b1f", "793919", "models/props_well_event/pumpkin_01.mdl" },
};

/**
 * Map, a model that props name and nobody has, the game's own one ("" takes those props out) and its size (#4696).
 * The rocks of Desert Fort are the game's rock at three times its size.
 */
static const char MAPPROPS_MODELS[][][] =
{
	{ "mvm_desert_fort", "models/rocks/rock007scale3.mdl", "models/props_mining/rock007.mdl", "3" },
	{ "mvm_hangtown_v1_3", "models/props_movies/sniper_mug/sniper_mug.mdl", "models/props_powerhouse/powerhouse_mug.mdl", "1" },
	{ "mvm_hangtown_v1_3", "models/props_movies/oldgeezer/oldgeezer.mdl", "", "" },
	{ "mvm_decoyinvasion", "models/props_facemovie/gun_bracket/gun_bracket.mdl", "", "" },
	{ "mvm_wizardry", "models/player/items/all_class/xms_soldier_beard.mdl", "", "" },
	{ "mvm_winter_b5", "models/custom/player/gaben/pyro.mdl", "", "" },
	{ "slender_krusty_krab_b1", "spongebob/flower1.vmt", "", "" },
	{ "slender_krusty_krab_b1", "spongebob/flower2.vmt", "", "" },
	{ "slender_krusty_krab_b1", "spongebob/flower3.vmt", "", "" },
	{ "slender_krusty_krab_b1", "spongebob/flower4.vmt", "", "" },
	{ "slender_krusty_krab_b1", "spongebob/flower5.vmt", "", "" },
	{ "slender_krusty_krab_b1", "spongebob/flower6.vmt", "", "" },
	{ "slender_krusty_krab_b1", "spongebob/flower7.vmt", "", "" },
	{ "zm_goneship", "models/props_construction/screwdriver_01.mdl", "", "" },
	{ "zm_nomercy", "models/weapons/c_models/c_pistol.mdl", "models/weapons/c_models/c_pistol/c_pistol.mdl", "1" },
	{ "szf_cityhunter_b3_jugfix2", "models/weapons/c_models/c_pistol.mdl", "models/weapons/c_models/c_pistol/c_pistol.mdl", "1" },
};

/** Map, the model that its ammo and health packs ask for and nobody has, and the game's own one (#3887). */
static const char MAPPROPS_PICKUPS[][][] =
{
	{ "vsh_polar_express_public", "models/items/ammopack_small_c.mdl", "models/items/ammopack_small.mdl" },
	{ "vsh_polar_express_public", "models/items/ammopack_medium_c.mdl", "models/items/ammopack_medium.mdl" },
	{ "vsh_polar_express_public", "models/items/ammopack_large_c.mdl", "models/items/ammopack_large.mdl" },
	{ "vsh_polar_express_public", "models/items/healthkit_small_c.mdl", "models/items/medkit_small.mdl" },
	{ "vsh_polar_express_public", "models/items/medkit_medium_c.mdl", "models/items/medkit_medium.mdl" },
	{ "vsh_hakurei_shrine_v3", "models/items/plate_steak.mdl", "models/items/plate.mdl" },
	{ "zm_boatescape_xy", "models/items/ammopblu_medium.mdl", "models/items/ammopack_medium.mdl" },
	{ "zm_boatescape_xy", "models/items/ammopblu_large.mdl", "models/items/ammopack_large.mdl" },
	{ "zm_boatescape_xy", "models/items/medblu_medium.mdl", "models/items/medkit_medium.mdl" },
	{ "zm_boatescape_xy", "models/items/medred_large.mdl", "models/items/medkit_large.mdl" },
};

/** Map, and a picture on its walls that nobody has: it goes, else players see a purple square (#5370). */
static const char MAPPROPS_DECALS[][][] =
{
	{ "slender_zombie_mall_a2_demonhamster", "decals/offwllvent" },
	{ "slender_zombie_mall_a2_demonhamster", "decals/miloutlet001" },
	{ "slender_zombie_mall_a2_demonhamster", "decals/parkingw" },
	{ "slender_zombie_mall_a2_demonhamster", "decals/parkingn" },
	{ "szf_atrium_a10_rsfix2", "signs/fireextinguisher01" },
	{ "zom_floating_city_v1", "decals/decalgraffiti050a_cs" },
};

/** Map, and the sky it means: its own setting names one that does not exist (#4200). */
static const char MAPPROPS_SKIES[][][] =
{
	{ "slender_egyptmansion_a3", "sky_nightfall_01" },
	{ "zom_indoor", "sky_day01_05" },
};

/**
 * Map, a point that its teleporters send players to and that it does not have, where it goes, and the way players look
 * there: "slender_atomics_b5" gets the exit of its arena at a spawn point of its waiting area (#4344).
 */
static const char MAPPROPS_POINTS[][][] =
{
	{ "slender_atomics_b5", "minigames_exit_tp", "496 -256 40", "0 180 0" },
};

/** Map, and a file that it names and does not pack. They are on FastDL only: the server itself does not need them. */
static const char MAPPROPS_FILES[][][] =
{
	{ "slender_turbine_lz_b6b_fix1", "materials/freak_fortress_2/alicedoll/pink.vmt" },
	{ "slender_assault_final", "materials/freak_fortress_2/alicedoll/pink.vmt" },
	{ "slender_turbine_lz_b6b_fix1", "materials/models/props_gameplay/ammo_box1_locker.vmt" },
	{ "slender_turbine_lz_b6b_fix1", "materials/models/props_gameplay/medkit_locker.vmt" },
	{ "slender_turbine_lz_b6b_fix1", "materials/models/props_gameplay/ammo_box2_locker.vmt" },
	{ "slender_assault_final", "materials/models/props_gameplay/ammo_box1_locker.vmt" },
	{ "slender_assault_final", "materials/models/props_gameplay/medkit_locker.vmt" },
	{ "slender_assault_final", "materials/models/props_gameplay/ammo_box2_locker.vmt" },
	{ "slender_assault_final", "materials/models/painkiller_76/sf2/jofre_problem/monika/face_misc.vmt" },
	{ "slender_parish_b2b", "materials/models/props_highway/greygrid.vmt" },
	{ "slender_skyhigh_vshfit_a1", "materials/concrete/concrete_floor_10.vmt" },
	{ "slender_fiveroundsatfreddys_b5", "materials/models/i6nis/bonnie/freddy_skeleton.vmt" },
	{ "slender_containmentbreach_v2a", "materials/effects/invulnfx_red.vmt" },
	{ "slender_atomics_b5", "sound/slender/gift_pickup.wav" },
	{ "slender_toy_fort_b3_fix1", "materials/jofre_stuff/monika_disappointed.vmt" },
	{ "slender_toy_fort_b3_fix1", "materials/jofre_stuff/monika_disappointed.vtf" },
	{ "vsh_horyuji_v1", "materials/etude/hyane2.vtf" },
	{ "vsh_horyuji_v1", "materials/etude/hyane3.vtf" },
	{ "vsh_horyuji_v1", "materials/etude/yanefinal.vtf" },
	{ "vsh_arakawa_b1a", "models/props_maritime/lighthouse02_skybox/lighthouse_002_skybox.vvd" },
	{ "vsh_arakawa_b1a", "models/props_maritime/lighthouse02_skybox/lighthouse_002_skybox.dx90.vtx" },
	{ "vsh_2fortdesk_v8", "materials/models/max/7e6a3457.vmt" },
	{ "vsh_polar_express_public", "materials/custom/wastestain003.vmt" },
	{ "zm_goneship", "materials/construction/brick/constructwall002.vmt" },
	{ "zm_goneship", "materials/construction/brick/constructwall002.vtf" },
	{ "zm_goneship", "materials/construction/wood/constructwood004.vmt" },
	{ "zm_goneship", "materials/construction/wood/constructwood004.vtf" },
	{ "zm_goneship", "materials/construction/wood/constructwood005b.vmt" },
	{ "zm_goneship", "materials/construction/wood/constructwood005.vtf" },
	{ "zm_goneship", "models/props_construction/barricade_one_panel.mdl" },
	{ "zm_goneship", "models/props_construction/barricade_one_panel.vvd" },
	{ "zm_goneship", "models/props_construction/barricade_one_panel.dx90.vtx" },
	{ "zm_goneship", "materials/models/props_construction/barricade_one_panel.vmt" },
	{ "zm_goneship", "materials/models/props_construction/barricade_one_panel.vtf" },
	{ "zm_goneship", "materials/models/props_construction/barricade_one_panel_red.vmt" },
	{ "zm_goneship", "materials/models/props_construction/barricade_one_panel_blue.vmt" },
	{ "zm_goneship", "models/props_construction/barricade_three_panel.mdl" },
	{ "zm_goneship", "models/props_construction/barricade_three_panel.vvd" },
	{ "zm_goneship", "models/props_construction/barricade_three_panel.dx90.vtx" },
	{ "zm_goneship", "materials/models/props_construction/barricade_three_panel.vmt" },
	{ "zm_goneship", "materials/models/props_construction/barricade_three_panel.vtf" },
	{ "zm_goneship", "materials/models/props_construction/barricade_three_panel_red.vmt" },
	{ "zm_goneship", "materials/models/props_construction/barricade_three_panel_blue.vmt" },
	{ "zm_goneship", "models/props_construction/barricade_two_panel.mdl" },
	{ "zm_goneship", "models/props_construction/barricade_two_panel.vvd" },
	{ "zm_goneship", "models/props_construction/barricade_two_panel.dx90.vtx" },
	{ "zm_goneship", "materials/models/props_construction/barricade_two_panel.vmt" },
	{ "zm_goneship", "materials/models/props_construction/barricade_two_panel.vtf" },
	{ "zm_goneship", "materials/models/props_construction/barricade_two_panel_red.vmt" },
	{ "zm_goneship", "materials/models/props_construction/barricade_two_panel_blue.vmt" },
	{ "zm_goneship", "models/props_construction/bulldozer.mdl" },
	{ "zm_goneship", "models/props_construction/bulldozer.vvd" },
	{ "zm_goneship", "models/props_construction/bulldozer.dx90.vtx" },
	{ "zm_goneship", "materials/models/props_construction/bulldozer.vmt" },
	{ "zm_goneship", "materials/models/props_construction/bulldozer.vtf" },
	{ "zm_goneship", "materials/models/props_construction/prop_lightwarp.vtf" },
	{ "zm_goneship", "materials/models/props_construction/bulldozer_blu.vmt" },
	{ "zm_goneship", "materials/models/props_construction/bulldozer_blu.vtf" },
	{ "zm_goneship", "materials/models/props_construction/bulldozer_red.vmt" },
	{ "zm_goneship", "materials/models/props_construction/bulldozer_red.vtf" },
	{ "zm_goneship", "models/props_construction/demolition_boxclosed.mdl" },
	{ "zm_goneship", "models/props_construction/demolition_boxclosed.vvd" },
	{ "zm_goneship", "models/props_construction/demolition_boxclosed.dx90.vtx" },
	{ "zm_goneship", "materials/models/props_construction/dyn_dynamiteboxclosed.vmt" },
	{ "zm_goneship", "materials/models/props_construction/dyn_dynamiteboxclosed.vtf" },
	{ "zm_goneship", "models/props_construction/demolition_boxcontent003.mdl" },
	{ "zm_goneship", "models/props_construction/demolition_boxcontent003.vvd" },
	{ "zm_goneship", "models/props_construction/demolition_boxcontent003.dx90.vtx" },
	{ "zm_goneship", "materials/models/props_construction/dyn_dynamiteboxcontents.vmt" },
	{ "zm_goneship", "materials/models/props_construction/dyn_dynamiteboxcontents.vtf" },
	{ "zm_goneship", "models/props_construction/demolition_boxopen.mdl" },
	{ "zm_goneship", "models/props_construction/demolition_boxopen.vvd" },
	{ "zm_goneship", "models/props_construction/demolition_boxopen.dx90.vtx" },
	{ "zm_goneship", "materials/models/props_construction/dyn_dynamiteboxopen.vmt" },
	{ "zm_goneship", "materials/models/props_construction/dyn_dynamiteboxopen.vtf" },
	{ "zm_goneship", "models/props_construction/demolition_detonator.mdl" },
	{ "zm_goneship", "models/props_construction/demolition_detonator.vvd" },
	{ "zm_goneship", "models/props_construction/demolition_detonator.dx90.vtx" },
	{ "zm_goneship", "materials/models/props_construction/dyn_detonator.vmt" },
	{ "zm_goneship", "materials/models/props_construction/dyn_detonator.vtf" },
	{ "zm_goneship", "models/props_construction/demolition_dynamitestickpack.mdl" },
	{ "zm_goneship", "models/props_construction/demolition_dynamitestickpack.vvd" },
	{ "zm_goneship", "models/props_construction/demolition_dynamitestickpack.dx90.vtx" },
	{ "zm_goneship", "materials/models/props_construction/dyn_dynamite.vmt" },
	{ "zm_goneship", "materials/models/props_construction/dyn_dynamite.vtf" },
	{ "zm_goneship", "models/props_construction/demolition_spoolfat.mdl" },
	{ "zm_goneship", "models/props_construction/demolition_spoolfat.vvd" },
	{ "zm_goneship", "models/props_construction/demolition_spoolfat.dx90.vtx" },
	{ "zm_goneship", "materials/models/props_construction/dyn_spoolfat.vmt" },
	{ "zm_goneship", "materials/models/props_construction/dyn_spoolfat.vtf" },
	{ "zm_goneship", "models/props_construction/demolition_tape.mdl" },
	{ "zm_goneship", "models/props_construction/demolition_tape.vvd" },
	{ "zm_goneship", "models/props_construction/demolition_tape.dx90.vtx" },
	{ "zm_goneship", "materials/models/props_construction/dyn_tape.vmt" },
	{ "zm_goneship", "materials/models/props_construction/dyn_tape.vtf" },
	{ "zm_goneship", "models/props_construction/dumpster_body.mdl" },
	{ "zm_goneship", "models/props_construction/dumpster_body.vvd" },
	{ "zm_goneship", "models/props_construction/dumpster_body.dx90.vtx" },
	{ "zm_goneship", "materials/models/props_construction/dumpster_body_01.vmt" },
	{ "zm_goneship", "materials/models/props_construction/dumpster_body_01.vtf" },
	{ "zm_goneship", "materials/models/props_construction/dumpster_body_02.vmt" },
	{ "zm_goneship", "materials/models/props_construction/dumpster_body_02.vtf" },
	{ "zm_goneship", "materials/models/props_construction/dumpster_body_03.vmt" },
	{ "zm_goneship", "materials/models/props_construction/dumpster_body_03.vtf" },
	{ "zm_goneship", "models/props_construction/dumpster_lid.mdl" },
	{ "zm_goneship", "models/props_construction/dumpster_lid.vvd" },
	{ "zm_goneship", "models/props_construction/dumpster_lid.dx90.vtx" },
	{ "zm_goneship", "materials/models/props_construction/dumpster_lid_01.vmt" },
	{ "zm_goneship", "materials/models/props_construction/dumpster_lid_01.vtf" },
	{ "zm_goneship", "materials/models/props_construction/dumpster_lid_02.vmt" },
	{ "zm_goneship", "materials/models/props_construction/dumpster_lid_02.vtf" },
	{ "zm_goneship", "materials/models/props_construction/dumpster_lid_03.vmt" },
	{ "zm_goneship", "materials/models/props_construction/dumpster_lid_03.vtf" },
	{ "zm_goneship", "models/props_construction/excavator.mdl" },
	{ "zm_goneship", "models/props_construction/excavator.vvd" },
	{ "zm_goneship", "models/props_construction/excavator.dx90.vtx" },
	{ "zm_goneship", "materials/models/props_construction/excavator.vmt" },
	{ "zm_goneship", "materials/models/props_construction/excavator.vtf" },
	{ "zm_goneship", "models/props_construction/flatbed.mdl" },
	{ "zm_goneship", "models/props_construction/flatbed.vvd" },
	{ "zm_goneship", "models/props_construction/flatbed.dx90.vtx" },
	{ "zm_goneship", "materials/models/props_construction/flatbed_yellow.vmt" },
	{ "zm_goneship", "materials/models/props_construction/flatbed_yellow.vtf" },
	{ "zm_goneship", "materials/models/props_construction/flatbed_blu.vmt" },
	{ "zm_goneship", "materials/models/props_construction/flatbed_blu.vtf" },
	{ "zm_goneship", "materials/models/props_construction/flatbed_red.vmt" },
	{ "zm_goneship", "materials/models/props_construction/flatbed_red.vtf" },
	{ "zm_goneship", "models/props_construction/flatbed_cart001.mdl" },
	{ "zm_goneship", "models/props_construction/flatbed_cart001.vvd" },
	{ "zm_goneship", "models/props_construction/flatbed_cart001.dx90.vtx" },
	{ "zm_goneship", "materials/models/props_construction/flatbed_cart001.vmt" },
	{ "zm_goneship", "materials/models/props_construction/flatbed_cart001.vtf" },
	{ "zm_goneship", "models/props_construction/rubble011.mdl" },
	{ "zm_goneship", "models/props_construction/rubble011.vvd" },
	{ "zm_goneship", "models/props_construction/rubble011.dx90.vtx" },
	{ "zm_goneship", "materials/models/props_construction/rubble.vmt" },
	{ "zm_goneship", "materials/models/props_construction/rubble.vtf" },
	{ "zm_goneship", "materials/models/props_construction/rubble_skin1.vmt" },
	{ "zm_goneship", "materials/models/props_construction/rubble_skin1.vtf" },
	{ "zm_goneship", "models/props_construction/skip_01.mdl" },
	{ "zm_goneship", "models/props_construction/skip_01.vvd" },
	{ "zm_goneship", "models/props_construction/skip_01.dx90.vtx" },
	{ "zm_goneship", "materials/models/props_construction/skip_01.vmt" },
	{ "zm_goneship", "materials/models/props_construction/skip_01.vtf" },
	{ "zm_goneship", "models/props_construction/tablesaw.mdl" },
	{ "zm_goneship", "models/props_construction/tablesaw.vvd" },
	{ "zm_goneship", "models/props_construction/tablesaw.dx90.vtx" },
	{ "zm_goneship", "materials/models/props_construction/tablesaw.vmt" },
	{ "zm_goneship", "materials/models/props_construction/tablesaw.vtf" },
	{ "zm_goneship", "models/props_construction/trailer_generator.mdl" },
	{ "zm_goneship", "models/props_construction/trailer_generator.vvd" },
	{ "zm_goneship", "models/props_construction/trailer_generator.dx90.vtx" },
	{ "zm_goneship", "materials/models/props_construction/trailer_generator.vmt" },
	{ "zm_goneship", "materials/models/props_construction/trailer_generator.vtf" },
	{ "zm_goneship", "materials/models/props_construction/trailer_generator_02.vmt" },
	{ "zm_goneship", "materials/models/props_construction/trailer_generator_02.vtf" },
	{ "zm_goneship", "models/props_construction/demolition_boxcontent002.mdl" },
	{ "zm_goneship", "models/props_construction/demolition_boxcontent002.vvd" },
	{ "zm_goneship", "models/props_construction/demolition_boxcontent002.dx90.vtx" },
	{ "zm_goneship", "models/props_construction/ladder_aframe_tall_folded.mdl" },
	{ "zm_goneship", "models/props_construction/ladder_aframe_tall_folded.vvd" },
	{ "zm_goneship", "models/props_construction/ladder_aframe_tall_folded.dx90.vtx" },
	{ "zm_goneship", "materials/models/props_construction/ladder_aframe.vmt" },
	{ "zm_goneship", "materials/models/props_construction/ladder_aframe.vtf" },
	{ "zm_goneship", "models/props_construction/powerdrill.mdl" },
	{ "zm_goneship", "models/props_construction/powerdrill.vvd" },
	{ "zm_goneship", "models/props_construction/powerdrill.dx90.vtx" },
	{ "zm_goneship", "models/props_construction/rubble015.mdl" },
	{ "zm_goneship", "models/props_construction/rubble015.vvd" },
	{ "zm_goneship", "models/props_construction/rubble015.dx90.vtx" },
	{ "zm_goneship", "models/props_construction/rubble017.mdl" },
	{ "zm_goneship", "models/props_construction/rubble017.vvd" },
	{ "zm_goneship", "models/props_construction/rubble017.dx90.vtx" },
	{ "zm_goneship", "models/props_construction/tape_measure.mdl" },
	{ "zm_goneship", "models/props_construction/tape_measure.vvd" },
	{ "zm_goneship", "models/props_construction/tape_measure.dx90.vtx" },
	{ "szf_city_escape_b5_jugfix", "materials/construction/brick/constructwall002b.vmt" },
	{ "szf_city_escape_b5_jugfix", "materials/construction/brick/constructwall002.vtf" },
	{ "szf_city_escape_b5_jugfix", "materials/construction/signs/sign001c.vmt" },
	{ "szf_city_escape_b5_jugfix", "materials/construction/signs/sign001c.vtf" },
	{ "szf_normandy_v6", "materials/maritime/nature/water_emerald_beneath.vmt" },
	{ "szf_normandy_v6", "materials/maritime/nature/water_emerald_beneath_dx80.vmt" },
	{ "szf_legoplaza_alpha4", "materials/models/props_construction/crane_ground.vmt" },
	{ "szf_legoplaza_alpha4", "materials/models/props_construction/crane_ground.vtf" },
	{ "szf_legoplaza_alpha4", "materials/models/props_construction/crane_mast.vmt" },
	{ "szf_legoplaza_alpha4", "materials/models/props_construction/crane_mast.vtf" },
	{ "szf_legoplaza_alpha4", "materials/models/props_construction/crane_extras_skybox.vmt" },
	{ "szf_legoplaza_alpha4", "materials/models/props_construction/crane_extras_skybox.vtf" },
	{ "szf_legoplaza_alpha4", "materials/models/props_construction/crane_top.vmt" },
	{ "szf_legoplaza_alpha4", "materials/models/props_construction/crane_top.vtf" },
	{ "szf_nighttower_v1_3", "materials/models/props_construction/dumpster_body_03.vtf" },
	{ "zom_planks_v2", "materials/flow/flow.vmt" },
	{ "zm_boatescape_xy", "materials/4chan/mindifisaveit2.vmt" },
	{ "zm_boatescape_xy", "materials/overlays/fedora.vmt" },
	{ "zom_egypt_v4", "materials/egypt/hyro_decal_01.vmt" },
	{ "zm_boatescape_xy", "materials/glass_refract_v2/glass_refract_hex01_tntred.vmt" },
	{ "szf_cavestory_reloaded_12", "materials/advancedweaponiser/wingshoes/scoutshoes_red.vmt" },
	{ "szf_nighttower_v1_3", "materials/custom textures/materials/maps/mario_kart_dm_d/dev/dev_blendmeasure_wvt_patch.vmt" },
	{ "szf_atrium_a10_rsfix2", "materials/models/props_mall/greygrid.vmt" },
	{ "szf_atrium_a10_rsfix2", "materials/models/props_mall/color_002.vmt" },
	{ "szf_legoplaza_alpha4", "materials/models/props_construction/skybox_building002.vmt" },
	{ "szf_not_mako_reactor_666", "materials/models/ponymodelsv2/fluttershy1.vmt" },
};

/** Whether a list of entities has this map at all, so that other maps are not searched. */
bool MapProps_Listed(const char[] map)
{
	for (int i = 0; i < sizeof(MAPPROPS_LIST); i++)
	{
		if (StrEqual(map, MAPPROPS_LIST[i][0], false))
		{
			return true;
		}
	}
	for (int i = 0; i < sizeof(MAPPROPS_MODELS); i++)
	{
		if (StrEqual(map, MAPPROPS_MODELS[i][0], false))
		{
			return true;
		}
	}
	for (int i = 0; i < sizeof(MAPPROPS_PICKUPS); i++)
	{
		if (StrEqual(map, MAPPROPS_PICKUPS[i][0], false))
		{
			return true;
		}
	}
	for (int i = 0; i < sizeof(MAPPROPS_DECALS); i++)
	{
		if (StrEqual(map, MAPPROPS_DECALS[i][0], false))
		{
			return true;
		}
	}
	char sky[64], name[64], origin[64], angles[64];
	int at = 0;
	return MapProps_Sky(map, sky, sizeof(sky))
		|| MapProps_NextPoint(map, at, name, sizeof(name), origin, sizeof(origin), angles, sizeof(angles));
}

/** The next point that this map lacks, from `at` on; `at` then points behind it. */
bool MapProps_NextPoint(const char[] map, int &at, char[] name, int nameLen, char[] origin, int originLen, char[] angles, int anglesLen)
{
	while (at < sizeof(MAPPROPS_POINTS))
	{
		int i = at++;
		if (StrEqual(map, MAPPROPS_POINTS[i][0], false))
		{
			strcopy(name, nameLen, MAPPROPS_POINTS[i][1]);
			strcopy(origin, originLen, MAPPROPS_POINTS[i][2]);
			strcopy(angles, anglesLen, MAPPROPS_POINTS[i][3]);
			return true;
		}
	}
	return false;
}

/** True for a map whose own sky does not exist; `sky` is the one it gets. */
bool MapProps_Sky(const char[] map, char[] sky, int maxlen)
{
	for (int i = 0; i < sizeof(MAPPROPS_SKIES); i++)
	{
		if (StrEqual(map, MAPPROPS_SKIES[i][0], false))
		{
			strcopy(sky, maxlen, MAPPROPS_SKIES[i][1]);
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

/** True for a prop that names a model nobody has; `model` is the one it names, then the one it gets, or "" when it goes. */
bool MapProps_Model(const char[] map, char[] model, int maxlen, char[] scale, int scaleLen)
{
	for (int i = 0; i < sizeof(MAPPROPS_MODELS); i++)
	{
		if (StrEqual(map, MAPPROPS_MODELS[i][0], false) && StrEqual(model, MAPPROPS_MODELS[i][1], false))
		{
			strcopy(model, maxlen, MAPPROPS_MODELS[i][2]);
			strcopy(scale, scaleLen, MAPPROPS_MODELS[i][3]);
			return true;
		}
	}
	return false;
}

/** True for a picture on a wall that nobody has. */
bool MapProps_Decal(const char[] map, const char[] texture)
{
	for (int i = 0; i < sizeof(MAPPROPS_DECALS); i++)
	{
		if (StrEqual(map, MAPPROPS_DECALS[i][0], false) && StrEqual(texture, MAPPROPS_DECALS[i][1], false))
		{
			return true;
		}
	}
	return false;
}

/** True for an ammo or health pack whose model is missing; `model` is the one that it asks for, then the one it gets. */
bool MapProps_Pickup(const char[] map, char[] model, int maxlen)
{
	for (int i = 0; i < sizeof(MAPPROPS_PICKUPS); i++)
	{
		if (StrEqual(map, MAPPROPS_PICKUPS[i][0], false) && StrEqual(model, MAPPROPS_PICKUPS[i][1], false))
		{
			strcopy(model, maxlen, MAPPROPS_PICKUPS[i][2]);
			return true;
		}
	}
	return false;
}

/** The next file that players need on this map, from `at` on; `at` then points behind it. */
bool MapProps_NextFile(const char[] map, int &at, char[] path, int maxlen)
{
	while (at < sizeof(MAPPROPS_FILES))
	{
		int i = at++;
		if (StrEqual(map, MAPPROPS_FILES[i][0], false))
		{
			strcopy(path, maxlen, MAPPROPS_FILES[i][1]);
			return true;
		}
	}
	return false;
}
