# Recorded games

Off by default (titantf/titan#259). When on, SourceTV records the games and titan.tf keeps the files.

- **The plugin** (`titan-server/demos.sp`): with `titan_demos 1` it asks titan.tf (`GET /demos/config`) before each file
  and records while somebody is on. A new file for each map, and at the first round or wave end after an hour. It stops
  a minute after the last player left and at the map end, and never records while voice chat is on.
- **The uploader** (`demo-upload.py`, `titan-demo-upload.service`, runs as `tf2`): compresses and uploads a finished file,
  only while nobody is on the server. A file is deleted when titan.tf has confirmed it. The folder `tf/demos` keeps at
  most 1 GB, the oldest go first, and the daily clean-up deletes what is older than 7 days. When the uploader does
  not run, or less than 3 GB of the disk is free, the plugin does not record.

Switch it on, one server at a time:

1. `TITAN_SOURCETV=1` in `/etc/titan/server.env`, then `setup.sh --restart` with nobody on. SourceTV takes one slot of its
   own: the server starts with `TITAN_MAXPLAYERS` + 1.
2. Recordings on in the settings of titan.tf.
3. `titan_demos 1` in `cfg/sourcemod/titan-server.cfg` and in the console. The log says `Demos: recording demos/...`.

Switch it off: `titan_demos 0` stops a recording at once. `TITAN_SOURCETV=0` and a restart also take SourceTV and its slot
away.

What it costs (measured with bots, `game/tests/demo-cost.sh`): 4 to 5% of one processor core, about 70 MB of memory and
half a millisecond to a millisecond more for each frame.
