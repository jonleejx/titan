#!/usr/bin/env python3
"""Puts a game server on one plugin release and keeps it there, or lets it follow new releases again (titantf/titan#3251).

As root on the game server, or on every server at once with plugins-back.sh:
    plugins_back.py                                  read only: what each instance follows
    plugins_back.py titan plugins-v3.2.5.1259        go back to that release and stay
    plugins_back.py titan stable                     follow new releases again
It writes the release in place of the old one in /etc/plugin-pull/<instance>.sources and starts one update. Nothing else
in the file changes, and an instance without a line for that repo is left alone. The game is not restarted: the plugins
load at the next map change, at once on an empty server. plugin-pull-rollback only undoes the last update, and the next
release from main then comes in as usual.
"""
import glob, json, os, re, shutil, subprocess, sys, urllib.request

for folder in ("/usr/local/lib/plugin-pull", os.path.dirname(os.path.abspath(sys.argv[0] or "."))):
    sys.path.insert(0, folder)
import plugin_github as github  # noqa: E402

ETC = "/etc/plugin-pull"
RELEASE = "https://github.com/titantf/{}/releases/download/{}/manifest.json"


def exists(repo, tag):
    try:
        with urllib.request.urlopen(RELEASE.format(repo, tag), timeout=20) as r:
            return r.status == 200
    except OSError as e:
        print(f"{repo} {tag}: {e}")
        return False


def edited(text, repo, to):
    """The sources text with `to` as the release of `repo`, or None when it has no line for that repo. A sha256 belongs
    to the old release, so it goes. A comment at the end of the line stays."""
    line = re.compile(rf"^([ \t]*{re.escape(repo)}[ \t]+)[^\s#]+(?:[ \t]+[^\s#]+)?(?=[ \t]*(?:#.*)?$)", re.M)
    new, n = line.subn(lambda m: m.group(1) + to, text)
    return new if n == 1 else None


def write(path, text):
    """Swaps the file in one step, after plugin-pull's own reader accepts it. Owner and mode stay."""
    old, tmp = os.stat(path), path + ".new"
    with open(tmp, "w") as f:
        f.write(text)
    try:
        github.read_sources(tmp)
        shutil.copymode(path, tmp)
        os.chown(tmp, old.st_uid, old.st_gid)
        shutil.copy2(path, path + ".before-back")
        os.replace(tmp, path)
    finally:
        if os.path.exists(tmp):
            os.unlink(tmp)


def update(instance):
    """An update now. True when it ended well. Twice: the timer's own run can be going on, and it read the old file."""
    return all([subprocess.run(["systemctl", "start", f"plugin-pull@{instance}.service"], timeout=900).returncode == 0
                for _ in range(2)])


def installed(instance, repo, etc):
    """The release of `repo` that plugin-pull.py installed last on this instance, or None."""
    with open(os.path.join(etc, instance + ".env")) as f:
        env = dict(line.strip().split("=", 1) for line in f if "=" in line)
    try:
        with open(os.path.join(env["PLUGINS_DIR"].strip("\"'"), "..", "plugin-pull-backup", "installed.json")) as f:
            return json.load(f).get("github/" + repo)
    except FileNotFoundError:
        return None


def main(args, etc=ETC, found=exists, run=update):
    if len(args) not in (0, 2) or args and (args[0] not in github.REPOS or not github.TAG_RE.match(args[1])):
        print(__doc__)
        return 2
    files = sorted(glob.glob(os.path.join(etc, "*.sources")))
    if not files:
        print(f"no *.sources in {etc}")
        return 1
    if args and args[1] != "stable" and not found(*args):
        print("no such release, nothing changed")
        return 1
    bad = changed = 0
    for path in files:
        name = os.path.basename(path)[:-len(".sources")]
        try:
            if args:
                with open(path) as f:
                    text = f.read()
                new = edited(text, *args)
                if new is None:
                    print(f"{name}: no line for {args[0]}, left alone")
                    continue
                if new != text:
                    write(path, new)
                changed += 1
                if args[1] != "stable":  # a New Year show holds updates back, not a way back (plugin_pause.py)
                    with open(os.path.join(etc, "now"), "w"):
                        pass
                if not run(name):
                    print(f"{name}: the update FAILED, see journalctl -u plugin-pull@{name}")
                    bad = 1
                now = installed(name, args[0], etc)
                if args[1] not in ("stable", now):
                    print(f"{name}: NOT on {args[1]} yet, see journalctl -u plugin-pull@{name}")
                    bad = 1
            on, delay, sources = github.read_sources(path)
            print(f"{name}: updates {'on' if on else 'OFF'}, delay {delay // 60} min, "
                  + ", ".join(f"{repo} {tag} (installed: {installed(name, repo, etc)})" for repo, tag, _ in sources))
            bad = bad or int(bool(args) and not on)
        except (OSError, KeyError, ValueError, subprocess.TimeoutExpired) as e:
            print(f"{name}: FAILED, {type(e).__name__}: {e}")
            bad = 1
    return bad or int(bool(args) and not changed)


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
