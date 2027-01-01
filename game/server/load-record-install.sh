#!/bin/sh
# Install load-record.py and its service: does a game that went silent while it loads still send (titantf/titan#5270)?
# Temporary, so setup.sh does not run this: the service deletes itself on the date in load-record.py (UNTIL).
# The game server is not touched or restarted:
#
#   sudo sh load-record-install.sh           install or update
#   sudo sh load-record-install.sh remove    take it off before its date
#
# Results: journalctl -u titan-load-record -o short-iso
set -eu
[ "$(id -u)" = 0 ] || { echo "run with sudo"; exit 2; }
here=$(cd "$(dirname "$0")" && pwd)
bin=/srv/titan/bin
unit=/etc/systemd/system/titan-load-record.service

if [ "${1:-}" = remove ]; then
	systemctl disable -q --now titan-load-record.service || true
	rm -f "$unit" "$bin/load-record.py"
	systemctl daemon-reload
	echo "load record removed"
	exit 0
fi
command -v tcpdump >/dev/null || { echo "tcpdump is missing"; exit 1; }
install -d -m 755 "$bin"
install -m 755 "$here/load-record.py" "$bin/load-record.py"
# ReadWritePaths: it deletes its own two files at the end. on-failure: and then stays stopped.
cat > "$unit" <<EOF
[Unit]
Description=titan: what a game sends that went silent while it loads, until 15 January (game/server/load-record.py, titantf/titan#5270)
After=network-online.target
Wants=network-online.target

[Service]
ExecStart=/usr/bin/python3 -I $bin/load-record.py
Restart=on-failure
RestartSec=10
# The stop goes to tcpdump too
TimeoutStopSec=5
NoNewPrivileges=true
ProtectSystem=strict
ReadWritePaths=/etc/systemd/system $bin
ProtectHome=true
PrivateTmp=true
Nice=19
CPUQuota=5%
MemoryMax=60M

[Install]
WantedBy=multi-user.target
EOF
systemctl daemon-reload
systemctl enable -q titan-load-record.service
systemctl restart titan-load-record.service
echo "load record installed: journalctl -u titan-load-record"
