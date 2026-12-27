#!/bin/bash
# Shows on a real TF2 server that a vote waits for the last player when another one votes and then leaves
# (titantf/titan#3150). The same server runs the vote without the fix first, which has to close too early: else this
# test would prove nothing. .github/workflows/vote-leave.yml runs it as root on a throwaway GitHub-hosted runner, never
# on a live server.
#
#   vote-leave.sh <out dir>     gets the log lines
#
# Bots vote here. NativeVotes shows its panel to people only, so the test's own build of it shows the panel to bots too.
set -euo pipefail
[[ ${GITHUB_ACTIONS:-} == true && $(id -u) == 0 && ! -e /srv/tf2 ]] || { echo "only as root on a fresh GitHub-hosted runner"; exit 2; }
OUT=$1
ROOT=$(cd "$(dirname "$0")/../.." && pwd)
NATIVEVOTES=6d7b84e3bbe87d9b436f356b5ac52e9b869eb171 # of sapphonie/sourcemod-nativevotes-updated (GPL-3.0)
FIFO=/run/vote-console LOG=/var/log/srcds.log
say() { echo; echo "=== $*"; }
smlog() { cat $SM/logs/L*.log 2>/dev/null | tr -d '\r' || true; }
smerrors() { cat $SM/logs/errors_*.log 2>/dev/null | tr -d '\r' || true; }
die() { echo "FAILED: $*"; cp $SM/logs/*.log "$LOG" "$OUT/" 2>/dev/null || true; smlog | tail -n 40; smerrors | tail -n 40; tail -n 40 "$LOG" 2>/dev/null || true; exit 1; }
. "$ROOT/game/tests/tf2-server.sh"
SM=$TF/addons/sourcemod
mkdir -p "$OUT"

say "the plugins" # first, as TF2 takes minutes to download
export VENDOR_CACHE=/var/cache/titan-vendor
mkdir -p /tmp/sm
bash "$ROOT/game/scripts/vendor.sh" fetch sourcemod /tmp/sm
SPCOMP=/tmp/sm/addons/sourcemod/scripting/spcomp64
git init -q /tmp/nativevotes
git -C /tmp/nativevotes fetch -q --depth 1 https://github.com/sapphonie/sourcemod-nativevotes-updated.git $NATIVEVOTES
git -C /tmp/nativevotes checkout -q FETCH_HEAD
sed -i 's/ || IsFakeClient(clients\[i\])//' /tmp/nativevotes/addons/sourcemod/scripting/nativevotes.sp
[[ -n $(git -C /tmp/nativevotes diff --name-only) ]] || die "NativeVotes changed: bots would not see the panel"
(cd /tmp/nativevotes/addons/sourcemod/scripting && $SPCOMP nativevotes.sp -i/tmp/sm/addons/sourcemod/scripting/include -v0 -o/tmp/nativevotes.smx) || die "NativeVotes does not compile"
SOURCES=$ROOT/game/tf/addons/sourcemod/scripting
for p in vote-leave-test vote-leave-fix; do
	(cd /tmp && $SPCOMP "$ROOT/game/tests/vote-leave/$p.sp" -i/tmp/sm/addons/sourcemod/scripting/include -i"$SOURCES" -i"$SOURCES/include" -i"$ROOT/game/server/plugins/include" -o"/tmp/$p.smx") || die "$p does not compile"
done

tf2_server
for a in metamod sourcemod; do bash "$ROOT/game/scripts/vendor.sh" fetch $a $TF; done
rm -f $SM/plugins/{nextmap,randomcycle,rockthevote,nominations,mapchooser}.smx
cp -r "$ROOT"/game/tf/addons/sourcemod/translations/. $SM/translations/
cp /tmp/{nativevotes,vote-leave-test,vote-leave-fix}.smx $SM/plugins/
mkdir -p $SM/logs $TF/cfg/sourcemod
printf 'hostname "vote leave"\nsv_lan 1\nmp_timelimit 0\nsv_hibernate_when_empty 0\ntf_allow_server_hibernation 0\nmp_waitingforplayers_time 1\ntf_bot_join_after_player 0\ntf_bot_quota 6\ntf_bot_quota_mode normal\nlog on\n' >$TF/cfg/server.cfg
chown -R tf2:tf2 $TF/addons $TF/cfg
mkfifo $FIFO; exec 9<>$FIFO

wait_for() { # seconds, regex in the plugin log
	local end=$((SECONDS + $1))
	while ((SECONDS < end)); do
		smlog | grep -E "$2" >/dev/null && return 0
		pgrep -x srcds_linux >/dev/null || die "the server stopped"
		sleep 1
	done
	return 1
}
run() { # name of the run: one vote from its start until the third player left
	say "the vote $1"
	local try
	for try in {1..12}; do # until three bots are in
		echo "vote_leave $1" >&9
		wait_for 15 "$1: done" && break
	done
	wait_for 1 "$1: done" || die "no vote $1"
	sleep 7 # the panel is free again five seconds after a vote
	smlog | grep "Vote leave test: $1: " | tee "$OUT/$1.txt"
}
has() { grep -q "$2" "$OUT/$1.txt" || die "the vote $1: no line '$2'"; }

(cd $SRV && setsid script -qfc "setpriv --reuid=tf2 --regid=tf2 --init-groups env HOME=$T LD_LIBRARY_PATH=.:bin ./srcds_linux -game tf -console -norestart -insecure -port 27015 +ip 0.0.0.0 +sv_lan 1 +maxplayers 32 +map koth_viaduct" /dev/null <$FIFO >>$LOG 2>&1) &
END=$((SECONDS + 60))
until pgrep -x srcds_linux >/dev/null; do ((SECONDS < END)) || die "the server did not start"; sleep 1; done
wait_for 240 'Vote leave test: ready' || die "the map did not start"

echo 'sm plugins unload vote-leave-fix' >&9
run without
echo 'sm plugins load vote-leave-fix' >&9
run with
pgrep -x srcds_linux >/dev/null || die "the server stopped after the votes"
echo quit >&9
smerrors | cut -c1-300 | tee "$OUT/errors.txt"

has without 'closed while the third player has not voted'
has with 'open while the third player has not voted'
has with 'ended with 2 votes'
! grep -q 'vote-leave-fix\|No vote is in progress' "$OUT/errors.txt" || die "the fix makes a script error"

say "PASSED"
cat >>"$GITHUB_STEP_SUMMARY" <<END
**A vote waits for the last player when another one votes and leaves** (TF2 $(sed -n 's/^PatchVersion=//p' $TF/steam.inf | tr -d '\r'))

- Three players, one votes and leaves, one votes: the vote stays open, and ends with 2 votes when the third one votes.
- The same vote without the fix closed before the third one voted.
- A player who leaves right after the vote causes no script error.
- Not shown: the game's own votes, and votes of people instead of bots.
END
