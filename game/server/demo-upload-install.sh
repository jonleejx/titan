#!/bin/sh
# Install demo-upload.py and its service: recorded games to titan.tf (titantf/titan#259, DEMOS.md).
# setup.sh runs this when TITAN_SOURCETV=1. Alone it changes nothing in the game and does not restart it:
#
#   sudo sh demo-upload-install.sh
#
# Check:   systemctl status titan-demo-upload; journalctl -u titan-demo-upload -n 20
# Remove:  sudo systemctl disable --now titan-demo-upload; sudo rm /etc/systemd/system/titan-demo-upload.service
set -eu
[ "$(id -u)" = 0 ] || { echo "run with sudo"; exit 2; }
here=$(cd "$(dirname "$0")" && pwd)
bin=/srv/titan/bin
demos=/srv/tf2/server/tf/demos

install -d -m 755 "$bin"
install -m 755 "$here/demo-upload.py" "$bin/demo-upload.py"
install -d -m 755 -o tf2 -g tf2 "$demos"
cat > /etc/systemd/system/titan-demo-upload.service <<EOF
[Unit]
Description=titan: recorded games to titan.tf while nobody plays (game/server/demo-upload.py, titantf/titan#259)
After=network-online.target
Wants=network-online.target

[Service]
User=tf2
Group=tf2
ExecStart=/usr/bin/python3 -I $bin/demo-upload.py
Restart=always
RestartSec=60
NoNewPrivileges=true
ProtectSystem=strict
ReadWritePaths=$demos
ProtectHome=true
PrivateTmp=true
Nice=19
IOSchedulingClass=idle
CPUQuota=10%
MemoryMax=100M

[Install]
WantedBy=multi-user.target
EOF
systemctl daemon-reload
systemctl enable -q titan-demo-upload.service
systemctl restart titan-demo-upload.service
echo "demo upload installed: journalctl -u titan-demo-upload"
