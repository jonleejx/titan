# Maps on hold

A map on the hold list (titantf/titan#1453) does not load on any server. `changelevel`, `map`, `sm_map`,
`sm_setnextmap`, `sm_votemap`, `sm_nominate` and `sm_nextmap` answer "This map is on hold because ...",
and the rotation and the votes skip it. The site's consoles and map pools refuse it with the same
message, and a pool that still has the map is sent to its server without it.

The list is in two files, because a game server gets only compiled plugins at a map change:
`plugins/titan-mapfetch/held.sp` and `packages/contracts/src/held-maps.ts`. Add the map and the reason to
both to hold it, delete it from both to lift the hold. The new list loads at each server's next map
change. A test fails when the two differ. A Workshop map needs two entries: `workshop_<id>`, its name in
pools and vote lists, and the map's own name. For a test of a held map on an empty test server, run
`sm plugins unload titan-mapfetch` there first.

To let **one** server play a held map again for a watched trial, write the map's name in
`tf/addons/sourcemod/configs/titan-map-trial.txt` on that server and add the map to that server's map
cycle (`tf/cfg/mapcycle.txt`; an edit of the server's map pool on the site writes that file again without the map).
The hold is lifted there at once and `missions-pulled.txt` skips the map from the next map change; every other
server and the site keep the hold. To end the trial, delete the file: the map is on hold again at once, and the map
cycle line is passed over. No release or restart is needed.

A trial also ends by itself. When three or more players' games go silent within 5 seconds on the map and do not
answer again, titan-server renames the file to `titan-map-trial.txt.ended` and logs what was going on:

```bash
grep -h -E '\[Drop\] (group|trial)' tf/addons/sourcemod/logs/L*.log
```

On the maps in `titan-mvm/quiet.sp` (episode 7 now) some effects are off, on every server.

```bash
grep -h 'maps on hold:' tf/addons/sourcemod/logs/L*.log | tail -1   # the list this server loaded
```
