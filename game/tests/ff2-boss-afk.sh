#!/bin/bash
# The boss of the real Freak Fortress 2 goes AFK or leaves, on a real TF2 server with the real
# titan-players/arena_afk.sp (titantf/titan#3268): the round ends, the next round has one boss who is somebody else, and
# the old boss can come back. It also shows the fault without the fix.
# .github/workflows/ff2-boss-afk.yml runs it as root on a throwaway GitHub-hosted runner, never on a live server.
#
#   ff2-boss-afk.sh <out dir>     gets checks.txt and the logs
#
# ff2-boss-afk-test.sp plays the rounds. FF2 is the build of game/server/setup-addons.sh with Saxton Hale as its only
# boss. Not here: titan-players itself, and afkff2bossslayer and vshbots_logic, whose source we do not have.
set -euo pipefail
[[ ${GITHUB_ACTIONS:-} == true && $(id -u) == 0 && ! -e /srv/tf2 ]] || { echo "only as root on a fresh GitHub-hosted runner"; exit 2; }
OUT=$1
ROOT=$(cd "$(dirname "$0")/../.." && pwd)
SCRIPTING=$ROOT/game/tf/addons/sourcemod/scripting
MAP=arena_lumberyard PORT=27235
FIFO=/run/ff2-boss LOG=/var/log/srcds-ff2-boss.log
. "$ROOT/game/tests/tf2-server.sh"
SM=$TF/addons/sourcemod
say() { echo; echo "=== $*"; }
smlog() { cat $SM/logs/L*.log 2>/dev/null | tr -d '\r' || true; }
keep() {
	smlog >"$OUT/sourcemod.log"
	tr -d '\r' <$LOG 2>/dev/null | sed -E 's/\b([0-9]{1,3}\.){3}[0-9]{1,3}\b/x.x.x.x/g' >"$OUT/console.log" || true
	cat $SM/logs/errors_*.log 2>/dev/null | tr -d '\r' >"$OUT/errors.log" || true
	chmod -R a+rX "$OUT"
}
die() { echo "FAILED: $*" | tee -a "$OUT/checks.txt"; keep; tail -n 40 "$OUT/sourcemod.log"; tail -n 40 "$OUT/console.log"; exit 1; }
mkdir -p "$OUT"
: >"$OUT/checks.txt"

say "the plugins" # first, as TF2 takes minutes to download
export VENDOR_CACHE=/var/cache/titan-vendor
mkdir -p /tmp/sm /tmp/plugins /tmp/ff2
bash "$ROOT/game/scripts/vendor.sh" fetch compiler /tmp/sm
S=/tmp/sm/addons/sourcemod/scripting
for p in game/tests/ff2-boss-afk-test game/server/plugins/tf2attributes; do
	(cd /tmp && $S/spcomp64 "$ROOT/$p.sp" -i"$SCRIPTING" -i"$S/include" -i"$SCRIPTING/include" -v0 -o"/tmp/plugins/$(basename $p).smx") || die "$p does not compile"
done
pinned() { # url, sha256, file: the pins of game/server/setup-addons.sh
	grep -qF "$2" "$ROOT/game/server/setup-addons.sh" || die "setup-addons.sh has another build of $3 now: take its address and sum over"
	curl -fsSL --retry 3 --max-time 300 -o "/tmp/ff2/$3" "$1" && echo "$2  /tmp/ff2/$3" | sha256sum -c --quiet - || die "$3 did not download"
}
UTILS=https://github.com/nosoop/SM-TFUtils/releases/download/1.5.1.2
ECON=https://github.com/nosoop/SM-TFEconData/releases/download/0.19.1.10
pinned https://github.com/Batfoxkid/Freak-Fortress-2-Rewrite/releases/download/1.3.319/New-Install-Package-1.3.319.zip \
	08ce8ab9d53809f1f5d7b8fb899d73ee1e481973f690bf03bdfbe5eeeccc48a4 ff2.zip
pinned $UTILS/tf2utils.smx 5e5245674c987ba4493bf0b56b8a5cf857671c70431d6368152e8c5a0fd9c0e8 tf2utils.smx
pinned $UTILS/tf2.utils.nosoop.txt 2b25355214dde7aec76d349e65daf6feb14ab165ba3855f4fa8f5b720d796ebb tf2.utils.nosoop.txt
pinned $ECON/tf_econ_data.smx 80fc257d32165fd14fa71cb8616a66dcf2e233a0ee0155e78bc36be85180ca67 tf_econ_data.smx
pinned $ECON/tf2.econ_data.txt cdeb0421fa235e208d9df394f147e559a32e684345e9b0a70a8f71906eec7abe tf2.econ_data.txt

tf2_server
[[ -f $TF/maps/$MAP.bsp ]] || die "TF2 has no $MAP any more"
for a in metamod sourcemod tf2items; do bash "$ROOT/game/scripts/vendor.sh" fetch $a $TF; done
rm -f $SM/plugins/{nextmap,randomcycle,rockthevote,nominations,mapchooser}.smx
# As setup-addons.sh does it, without the boss packs.
unzip -qo /tmp/ff2/ff2.zip -d /tmp/ff2/zip
F=/tmp/ff2/zip/New-Install-Package A=$ROOT/game/tf/addons/sourcemod
mkdir -p $SM/logs $SM/{configs,data}/freak_fortress_2 $TF/cfg/sourcemod
cp $F/addons/sourcemod/plugins/*.smx /tmp/ff2/{tf2utils,tf_econ_data}.smx /tmp/plugins/*.smx $SM/plugins/
cp $F/addons/sourcemod/data/freak_fortress_2/{maps,modifiers}.cfg "$A/data/freak_fortress_2/loadout.cfg" $SM/data/freak_fortress_2/
cp $F/addons/sourcemod/configs/freak_fortress_2/*.cfg $SM/configs/freak_fortress_2/
cp "$A"/configs/freak_fortress_2/*.cfg $SM/configs/freak_fortress_2/
cp $F/addons/sourcemod/translations/ff2_rewrite.phrases.txt $SM/translations/
cp "$A"/gamedata/{ff2,tf2.attributes}.txt /tmp/ff2/{tf2.utils.nosoop,tf2.econ_data}.txt $SM/gamedata/
for d in models materials sound scripts; do [[ ! -d $F/$d ]] || cp -r "$F/$d" $TF/; done
[[ -f $SM/configs/freak_fortress_2/saxtonhale.cfg ]] || die "this FF2 has no Saxton Hale"
printf '"1"\n{\n\t"name"\t"Test"\n\t"hidden"\t"false"\n\t"bosses"\n\t{\n\t\t"saxtonhale"\t""\n\t}\n}\n' >$SM/data/freak_fortress_2/characters.cfg
cat >$TF/cfg/server.cfg <<'CFG'
hostname "an AFK boss"
sv_lan 1
mp_timelimit 0
mp_winlimit 0
mp_maxrounds 0
mp_bonusroundtime 8
mp_waitingforplayers_time 15
mp_idledealmethod 0
mp_autoteambalance 0
sv_hibernate_when_empty 0
tf_allow_server_hibernation 0
tf_bot_quota 0
log on
sv_logecho 1
CFG
chown -R tf2:tf2 $TF/addons $TF/cfg $TF/scripts

say "the rounds"
mkfifo $FIFO; exec 9<>$FIFO
: >$LOG
cd $SRV
setsid script -qfc "setpriv --reuid=tf2 --regid=tf2 --init-groups env HOME=$T LD_LIBRARY_PATH=.:bin ./srcds_linux -game tf -console -norestart -insecure -nohltv -port $PORT +ip 0.0.0.0 +sv_lan 1 +maxplayers 24 +map $MAP" /dev/null <$FIFO >>$LOG 2>&1 &
alive() { pgrep -x srcds_linux >/dev/null; }
for _ in {1..30}; do alive && break; sleep 1; done # it takes a moment to start
END=$((SECONDS + 660)) # eight rounds of about 30 seconds, and the start
until smlog | grep -q 'FB done'; do
	alive || die "the server stopped"
	((SECONDS < END)) || { echo 'sm plugins list' >&9; echo 'status' >&9; sleep 2; die "the rounds do not end"; }
	sleep 1
done
echo quit >&9

smlog | sed -nE 's/^.*FB (ok|FAILED|look): /\1: /p' | tee -a "$OUT/checks.txt"
keep
[[ ! -s $OUT/errors.log ]] || { echo "look: $(wc -l <"$OUT/errors.log") error lines in all, see errors.log" | tee -a "$OUT/checks.txt"; sort "$OUT/errors.log" | cut -c1-200 | head -n 20; }
if grep -q 'ff2-boss-afk-test' "$OUT/errors.log"; then echo "FAILED: the test plugin had errors" | tee -a "$OUT/checks.txt"; else echo "ok: no error of our code" | tee -a "$OUT/checks.txt"; fi
[[ -z ${GITHUB_STEP_SUMMARY:-} ]] || sed -E 's/^FAILED/**FAILED**/; s/^/- /' "$OUT/checks.txt" >>"$GITHUB_STEP_SUMMARY"
! grep -q '^FAILED' "$OUT/checks.txt" || { echo; echo "some checks failed"; exit 1; }
say "PASSED"
