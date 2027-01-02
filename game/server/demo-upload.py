#!/usr/bin/env python3
"""Recorded games (titantf/titan#259): sends the SourceTV files of this game server to titan.tf.

    demo-upload.py             look every minute (the titan-demo-upload service runs this as tf2)

The plugin titan-server writes tf/demos/<UTC start>_<server>_<map>.dem. This script compresses and uploads a finished
file while nobody is on the server, and stops in the middle when somebody joins. The API (routes /demos) gives an
address for one file that lasts an hour. A file is deleted only when the API says it has it, or that it never wants
it, or when the folder is over FOLDER_MAX (the oldest first). Each minute it touches uploader.ok, except on a full
disk: without a fresh one the plugin does not record.
"""
import calendar, gzip, http.client, json, os, re, shutil, subprocess, sys, time, urllib.parse

TF = "/srv/tf2/server/tf"
API_CFG = "addons/sourcemod/configs/titan/api.cfg"
ENV = "/etc/titan/server.env"
PLAYERS = "/srv/titan/bin/players.py"
NAME = re.compile(r"(\d{8}-\d{6})_([a-z0-9-]+)_([a-z0-9_-]+)\.dem(\.gz)?")
FOLDER_MAX = 1 << 30                    # bytes of demos on the disk
FREE_MIN = 3 << 30                      # with less free disk nothing new is recorded
QUIET = 300                             # seconds without a write: the recording is over
RATE = 2 << 20                          # bytes a second
BLOCK = 1 << 16
LOOK = 15                               # seconds between two looks for players while it works
PAUSE, PAUSE_MAX = 120, 6 * 3600        # wait after a failure, doubled each time
THERE = ((409, b"BlobAlreadyExists"), (403, b"UnauthorizedBlobOverwrite"))    # the store has the file already
NEVER = (400, 413)                      # the API's answers for a file it will not take later either


class Busy(Exception):
    """Somebody plays: stop and start again when the server is empty."""


class Failed(Exception):
    """The text is for the log: never an address or a key."""


def say(text):
    print(text, flush=True)


def read(path):
    try:
        with open(path, encoding="utf-8", errors="replace") as f:
            return f.read(1 << 16)
    except OSError:
        return ""


def first(pattern, text):
    m = re.search(pattern, text, re.M)
    return m.group(1) if m else ""


def humans():
    """Players on the server; None when it does not answer."""
    port = first(r"^TITAN_PORT=[\"']?(\d+)", read(ENV)) or "27015"
    try:
        out = subprocess.run([sys.executable, "-I", PLAYERS, "local", port], capture_output=True, text=True, timeout=15)
        return int(out.stdout)
    except (OSError, ValueError, subprocess.SubprocessError):
        return None


class Idle:
    """Called for each block: waits so that no more than RATE goes through, and raises Busy when somebody is on."""

    def __init__(self):
        self.start = self.looked = time.monotonic()
        self.done = 0

    def __call__(self, size):
        self.done += size
        now = time.monotonic()
        if now - self.looked >= LOOK:
            self.looked = now
            if humans() != 0:
                raise Busy
        time.sleep(max(0.0, self.start + self.done / RATE - now))


class Body:
    """The file as http.client reads it."""

    def __init__(self, f, idle):
        self.f, self.idle = f, idle

    def read(self, size=BLOCK):
        data = self.f.read(size)
        self.idle(len(data))
        return data


def connect(host):
    return http.client.HTTPSConnection(host, timeout=60, blocksize=BLOCK)


def request(method, url, headers, body=None):
    """(status, answer). A redirect is an answer like any other: it is not followed."""
    parts = urllib.parse.urlsplit(url)
    if parts.scheme != "https":
        raise Failed("an address that is not https")
    conn = connect(parts.netloc)
    try:
        try:
            conn.request(method, parts.path + ("?" + parts.query if parts.query else ""), body, headers)
        except (BrokenPipeError, ConnectionResetError):
            pass                         # refused before it had the whole file: the answer says why
        answer = conn.getresponse()
        return answer.status, answer.read(1 << 16)
    except (OSError, http.client.HTTPException) as e:
        raise Failed(type(e).__name__) from None
    finally:
        conn.close()


class Uploader:
    def __init__(self, tf=TF):
        self.tf, self.folder = tf, os.path.join(tf, "demos")
        self.waits = {}                  # start of a file's name: (failures, when to try again)

    # --- the folder

    def demos(self):
        """Our own files as (name, size, last write), the oldest first."""
        found = []
        for entry in os.scandir(self.folder):
            if NAME.fullmatch(entry.name) and entry.is_file(follow_symlinks=False):
                stat = entry.stat()
                found.append((entry.name, stat.st_size, stat.st_mtime))
        return sorted(found)

    def finished(self):
        return [name for name, _, written in self.demos() if time.time() - written >= QUIET]

    def delete(self, name, why):
        os.remove(os.path.join(self.folder, name))
        self.waits.pop(name.partition(".")[0], None)
        say(f"deleted {name}: {why}")

    def trim(self):
        """Keeps the folder under FOLDER_MAX. Never the file that is being recorded."""
        files = self.demos()
        total = sum(size for _, size, _ in files)
        for name, size, written in files:
            if total <= FOLDER_MAX:
                return
            if time.time() - written >= QUIET:
                self.delete(name, "the folder is full")
                total -= size

    def alive(self):
        if shutil.disk_usage(self.folder).free >= FREE_MIN:
            with open(os.path.join(self.folder, "uploader.ok"), "w"):
                pass

    # --- the API

    def api(self, method, path, body=None):
        cfg = read(os.path.join(self.tf, API_CFG))
        base, key = first(r'^\s*"base_url"\s+"([^"]+)"', cfg), first(r'^\s*"token"\s+"([^"]+)"', cfg)
        if not base or not key:
            raise Failed("no API address or key")
        headers = {"Authorization": "Bearer " + key, "User-Agent": "titan-demo-upload"}
        data = None
        if body is not None:
            data, headers["Content-Type"] = json.dumps(body).encode(), "application/json"
        status, raw = request(method, base.rstrip("/") + path, headers, data)
        if status in NEVER:
            return status, {}
        try:
            answer = json.loads(raw)
        except ValueError:
            answer = None
        if status != 200 or not isinstance(answer, dict):
            raise Failed(f"{path.split('/')[-1]}: HTTP {status}")
        return status, answer

    # --- one file

    def compress(self, name):
        """name.gz with the same time of the last write; the .dem goes when the .gz is whole."""
        source = os.path.join(self.folder, name)
        target = source + ".gz"
        with open(source, "rb") as raw, open(target + ".part", "wb") as out:
            body = Body(raw, Idle())
            with gzip.GzipFile(filename="", mode="wb", fileobj=out, compresslevel=6) as packed:
                shutil.copyfileobj(body, packed, BLOCK)
            out.flush()
            os.fsync(out.fileno())
        stat = os.stat(source)
        os.utime(target + ".part", (stat.st_atime, stat.st_mtime))
        os.replace(target + ".part", target)
        os.remove(source)
        return name + ".gz"

    def upload(self, name):
        """False when the site does not take demos now."""
        path = os.path.join(self.folder, name)
        start, _, level, _ = NAME.fullmatch(name).groups()
        started = calendar.timegm(time.strptime(start, "%Y%m%d-%H%M%S"))
        stat = os.stat(path)
        status, answer = self.api("POST", "/demos", {
            "file": name, "map": level, "startedAt": started, "endedAt": max(started, int(stat.st_mtime)),
            "sizeBytes": stat.st_size})
        if status in NEVER:
            self.delete(name, f"the site will not take it (HTTP {status})")
            return True
        if answer.get("enabled") is not True:
            return False
        if answer.get("uploaded") is True:
            self.delete(name, "the site has it")
            return True
        ident, url, headers = answer.get("id"), answer.get("uploadUrl"), answer.get("headers")
        if not re.fullmatch(r"[0-9a-f]{24}", str(ident)) or not isinstance(url, str) or not isinstance(headers, dict):
            raise Failed("demos: an answer that cannot be read")
        with open(path, "rb") as f:
            stored, text = request("PUT", url, {**headers, "Content-Length": str(stat.st_size)}, Body(f, Idle()))
        if stored != 201 and not any(stored == status and code in text for status, code in THERE):
            raise Failed(f"upload: HTTP {stored}")
        if self.api("POST", f"/demos/{ident}/done", {})[1].get("ok") is not True:
            raise Failed(f"done: not confirmed (upload HTTP {stored})")
        self.delete(name, f"uploaded, {stat.st_size >> 20} MB")
        return True

    def work(self):
        """All finished files, one after the other, while nobody is on."""
        due = [n for n in self.finished() if self.waits.get(n.partition(".")[0], (0, 0))[1] <= time.monotonic()]
        if not due or humans() != 0:
            return
        if self.api("GET", "/demos/config")[1].get("enabled") is not True:
            return
        for name in due:
            stem = name.partition(".")[0]
            try:
                if not self.upload(name if name.endswith(".gz") else self.compress(name)):
                    return
            except (Failed, OSError) as e:
                failures = self.waits.get(stem, (0, 0))[0] + 1
                pause = min(PAUSE_MAX, PAUSE * 2 ** min(failures, 10))
                self.waits[stem] = failures, time.monotonic() + pause
                say(f"{stem}: {e if isinstance(e, Failed) else type(e).__name__}; again in {pause // 60} min")
            self.alive()


def main():
    uploader, told = Uploader(), ""
    for entry in os.scandir(uploader.folder):
        if entry.name.endswith(".dem.gz.part"):    # cut off by a restart
            os.remove(entry.path)
    while True:
        why = ""
        try:
            uploader.trim()
            uploader.alive()
            uploader.work()
        except Busy:
            say("somebody plays: goes on when the server is empty")
        except (Failed, OSError) as e:
            why = str(e) if isinstance(e, Failed) else type(e).__name__
        if why and why != told:
            say(f"{why}; trying again until it works")
        told = why
        time.sleep(60)


if __name__ == "__main__":
    main()
