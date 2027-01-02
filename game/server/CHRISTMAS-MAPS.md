# Christmas maps

Christmas maps are in the rotation, the map votes and the nominations only in the Christmas season
(1 December 00:00 to 2 January 16:00 UTC, `include/titan/common/christmas.inc`, titantf/titan#6997).
They stay in the mapcycle file and on the disk, and an admin can still change to one. While the season is
off, `titan-mapfetch` writes the mapcycle without them to `addons/sourcemod/data/titan-votemaps.txt` and
names that file for `mapchooser` and `nominations` in `configs/maplists.cfg`, unless a list of its own is
named there. When the season starts it deletes the file, and SourceMod takes the mapcycle again. UMC
leaves them out by itself.
