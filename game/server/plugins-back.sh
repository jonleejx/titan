#!/usr/bin/env bash
# Every game server back on one plugin release, or on new releases again, in one go (titantf/titan#3251).
#   GROUP=<resource group> SERVERS="<machine> <machine> ..." game/server/plugins-back.sh [<repo> <release tag | stable>]
# Without a repo and a release it only reads. Needs the Azure CLI, signed in (AZ=<path> when it is not on PATH).
# What it does on each server: plugins_back.py. Exit 0 only when every server said yes.
set -euo pipefail
: "${GROUP:?resource group of the game servers}" "${SERVERS:?names of the game servers, with spaces}"
[ $# = 0 ] || [ $# = 2 ] || { sed -n '2,5p' "$0"; exit 2; }
for word in "$@"; do [[ $word =~ ^[A-Za-z0-9._-]+$ ]] || { echo "bad value: $word" >&2; exit 2; }; done
here=$(cd "$(dirname "$0")" && pwd)
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
{
	echo "python3 - $* <<'PLUGINS_BACK'"
	cat "$here/plugins_back.py"
	printf '%s\n' PLUGINS_BACK 'echo "exit $?"'
} > "$tmp/run.sh"
script=$tmp/run.sh
if command -v cygpath > /dev/null; then script=$(cygpath -m "$script"); fi # Git Bash
for server in $SERVERS; do
	"${AZ:-az}" vm run-command invoke -g "$GROUP" -n "$server" --command-id RunShellScript --scripts "@$script" \
		--query 'value[0].message' -o tsv > "$tmp/$server.out" 2>&1 &
done
wait
bad=0
for server in $SERVERS; do
	echo "== $server"
	grep -vE '^(Enable succeeded.*|\[stdout\]|\[stderr\]|exit 0|)[[:space:]]*$' "$tmp/$server.out" || true
	grep -qE '^exit 0[[:space:]]*$' "$tmp/$server.out" || { echo "FAILED on $server"; bad=1; }
done
exit $bad
