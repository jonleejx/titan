#!/bin/sh
# Install health-check.sh and its timer: a game server that is down or hangs is started again (titantf/titan#1803).
# And files-check.py: once a day it looks whether this server's files stay behind main (titantf/titan#3160).
# setup.sh runs this. On a server that is set up already, run it alone; the game server is not touched or restarted:
#
#   sudo sh health-check-install.sh
#
# Check:   journalctl -t titan-health -n 20; systemctl list-timers titan-tf2-health.timer
#          journalctl -u titan-files-check -n 5
# Remove:  sudo systemctl disable --now titan-tf2-health.timer titan-files-check.timer
set -eu
[ "$(id -u)" = 0 ] || { echo "run with sudo"; exit 2; }
here=$(cd "$(dirname "$0")" && pwd)
bin=/srv/titan/bin

install -d -m 755 "$bin"
# A new file, then a rename: a check that runs right now keeps reading the old one.
for f in health-check.sh staff-alert.py files-check.py; do
	install -m 755 "$here/$f" "$bin/$f.new"
	mv -f "$bin/$f.new" "$bin/$f"
done
cat > /etc/systemd/system/titan-tf2-health.service <<EOF
[Unit]
Description=titan TF2 server health check: start it when down, restart it when it hangs (game/server/health-check.sh, titantf/titan#1803)
[Service]
Type=oneshot
ExecStart=$bin/health-check.sh
EOF
cat > /etc/systemd/system/titan-tf2-health.timer <<EOF
[Unit]
Description=titan TF2 server health check, every 5 min
[Timer]
OnBootSec=10min
OnUnitActiveSec=5min
AccuracySec=30s
[Install]
WantedBy=timers.target
EOF
cat > /etc/systemd/system/titan-files-check.service <<EOF
[Unit]
Description=titan TF2 server files: tell staff when they stay behind main (game/server/files-check.py, titantf/titan#3160)
Wants=network-online.target
After=network-online.target
[Service]
Type=oneshot
ExecStart=/usr/bin/python3 -I $bin/files-check.py
Nice=19
IOSchedulingClass=idle
TimeoutStartSec=10min
EOF
cat > /etc/systemd/system/titan-files-check.timer <<EOF
[Unit]
Description=titan TF2 server files, once a day
[Timer]
OnCalendar=*-*-* 05:00:00 UTC
RandomizedDelaySec=1h
Persistent=true
[Install]
WantedBy=timers.target
EOF
systemctl daemon-reload
systemctl enable -q titan-tf2-health.timer titan-files-check.timer
systemctl restart titan-tf2-health.timer titan-files-check.timer
echo "health check installed: journalctl -t titan-health"
