#!/bin/bash
# Sourced by plugin-tests.sh for the test titan-custom-weapons (titantf/titan#886); never run alone and never on a live
# server. It puts titan-tf2loadout on the server with the plugins it needs and the weapon files of
# titantf/Custom-Weapons, at the same commit as our servers. The caller has ROOT, SCRIPTING, SM, say and die.
CW=/tmp/custom-weapons

cw_pinned() { # url, sha256, file
	curl -fsSL --retry 3 --max-time 120 -o "$CW/$3" "$1" && echo "$2  $CW/$3" | sha256sum -c --quiet - || die "$3 did not download, or is another file now"
}

cw_compile() { # the source, the scripting folder it is compiled with
	local name
	name=$(basename "$1" .sp)
	(cd /tmp && /tmp/sm/addons/sourcemod/scripting/spcomp64 "$1" -i"$2" -i/tmp/sm/addons/sourcemod/scripting/include -i"$2/include" -o"$CW/$name.smx") || die "$name does not compile"
}

custom_weapons_fetch() { # first, as TF2 takes minutes to download
	say "titan-tf2loadout, the plugins it needs and the weapon files"
	local s=$CW/scripting
	mkdir -p $CW
	bash "$ROOT/game/scripts/fetch-custom-weapons.sh" || die "the weapon files did not download"
	# The release of game/server/setup-addons.sh
	cw_pinned https://github.com/nosoop/SM-TFEconData/releases/download/0.19.1.10/tf_econ_data.smx 80fc257d32165fd14fa71cb8616a66dcf2e233a0ee0155e78bc36be85180ca67 tf_econ_data.smx
	cw_compile "$ROOT/game/server/plugins/tf2attributes.sp" "$SCRIPTING"
	# titan-tf2loadout with two changes: a bot counts as a player, and test_custom_choose does what a pick in the menu does.
	cp -r "$SCRIPTING" $s
	cp "$ROOT/game/tests/spy-disguise/bots.inc" $s/include/test-bots.inc
	# titan-api is not on this server, and titan/common/chat would make it a plugin that must be there.
	sed -i 's/^#include <sourcemod>$/&\n#include <test-bots>\n#undef REQUIRE_PLUGIN\n#include <titan\/api>\n#define REQUIRE_PLUGIN/' $s/titan-tf2loadout.sp
	grep -q '^#include <test-bots>$' $s/titan-tf2loadout.sp || die "a bot does not count as a player in titan-tf2loadout"
	cat >>$s/titan-tf2loadout.sp <<'EOF'

public void OnAllPluginsLoaded()
{
	RegServerCmd("test_custom_choose", Test_Choose, "<client> <slot> <weapon>");
}

Action Test_Choose(int args)
{
	char id[CUSTOM_ID];
	int client = GetCmdArgInt(1);
	GetCmdArg(3, id, sizeof(id));
	Custom_Choose(client, view_as<int>(TF2_GetPlayerClass(client)), GetCmdArgInt(2), id);
	return Plugin_Handled;
}
EOF
	cw_compile $s/titan-tf2loadout.sp $s
}

custom_weapons_install() { # after SourceMod
	cp $CW/{tf_econ_data,tf2attributes,titan-tf2loadout}.smx $SM/plugins/
	cp "$ROOT"/game/tf/addons/sourcemod/gamedata/tf2.{attributes,econ_data}.txt $SM/gamedata/
	mkdir -p $SM/configs/titan
	cp -r "$ROOT/build/game/custom-weapons/weapons" $SM/configs/titan/custom-weapons
	# A file that was cut off: refused, and the others still work.
	head -n 8 "$ROOT/build/game/custom-weapons/weapons/scout/pit-stop.txt" >$SM/configs/titan/custom-weapons/scout/broken.txt
}
