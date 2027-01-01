#!/usr/bin/env python3
"""Load record: does a game that went silent while it loads still send, and from which port (titantf/titan#5270)?

    load-record.py            follow the titan-tf2 journal (the titan-load-record service, as root)

The engine knows a player by address and port. A player whose router or provider gives their game a new port during
a silent load is still sending, but the engine drops those packets without a word and the player times out at 300 s.
The logs cannot tell that from a game that hangs. This writes down which of the two it is.

The console prints `status` every 30 s. A "spawning" player whose ping and loss did not change for SILENT seconds
sent nothing in that time. From then on one tcpdump counts what still comes from that player's address, until they
are in the game, AFTER seconds after they are gone, or LONGEST at most. It keeps only ports, sizes and times: no
contents, no capture file. The result is one line in this service's journal, with the userid and no address, name or account:

    userid=12 map-time=0:43 end=left waited=258s port=4307:n=0 port=59113:n=14,first=61s,last=250s,... icmp=0

n counts the game's own packets, query= the ones without a connection (a new join, the server browser), "other" is
a port of another player behind the same address. Times count from the start of the record.

Temporary: after UNTIL it stops and deletes its unit and this file.
"""
import calendar, ipaddress, json, os, re, selectors, subprocess, sys, time

UNTIL = calendar.timegm((2027, 1, 15, 0, 0, 0))
UNIT = "/etc/systemd/system/titan-load-record.service"
SILENT = 20.0         # seconds without a change; `status` comes every 30 s, so a record starts at 30 to 60 s
GONE = 100.0          # no status line for this long: the player is gone, also when the "disconnected" line was missed
AFTER = 240.0         # after a drop: the game may still hold the old connection and answer late
LONGEST = 600.0
AT_ONCE = 4           # records at the same time
PACKETS = 50000       # one record; tcpdump stops there
PORTS = 12            # ports in one result line
GAME_PORT = 27015

ROW = re.compile(r'^#\s+(\d+) ".*"\s+\[U:1:\d+\]\s+([\d:]+)\s+(\d+)\s+(\d+)\s+([a-z]+)\s+([\d.]+):(\d+)\s*$')
ENTERED = re.compile(r'<(\d+)><\[U:1:\d+\]><[^<>]*>" entered the game$')
LEFT = re.compile(r'<(\d+)><\[U:1:\d+\]><[^<>]*>" disconnected \(reason "')
PACKET = re.compile(r"^(\d+\.\d+) IP \S+?\.(\d+) > \S+?\.\d+: UDP, length (\d+)")
ICMP = re.compile(r"^\d+\.\d+ IP \S+ > \S+: ICMP ")


class Player:
    def __init__(self):
        self.sample = None      # (ping, loss) of the last status line
        self.since = 0.0        # when that first showed
        self.seen = 0.0
        self.address = self.port = None
        self.recorded = False   # one record per load


class Record:
    """What one tcpdump saw: feed() each of its lines."""

    def __init__(self, userid, address, port, loading, others, now):
        self.userid, self.address, self.port, self.loading = userid, address, port, loading
        self.others = others    # ports of other players at the same address
        self.start, self.end, self.stop_at = now, None, now + LONGEST
        self.ports = {port: [0, 0, 0.0, 0.0, 0, 0]}   # packets, queries, first, last, smallest, largest
        self.icmp = self.more = 0
        self.packet = None      # (time, port, size) of the line before, until its first bytes come

    def feed(self, line):
        m = PACKET.match(line)
        if m:
            self.flush(False)
            self.packet = float(m[1]), int(m[2]), int(m[3])
        elif line.startswith("\t0x0010:"):
            # Bytes 28 to 31 of the packet are the first 4 of the payload: ff ff ff ff without a connection.
            self.flush(line.split()[7:9] == ["ffff", "ffff"])
        elif ICMP.match(line):
            self.icmp += 1

    def flush(self, query):
        if self.packet is None:
            return
        (at, port, size), self.packet = self.packet, None
        p = self.ports.get(port)
        if p is None:
            if len(self.ports) >= PORTS:
                self.more += 1
                return
            p = self.ports[port] = [0, 0, 0.0, 0.0, 0, 0]
        if p[0] + p[1] == 0:
            p[2], p[4] = at, size
        p[1 if query else 0] += 1
        p[3], p[4], p[5] = at, min(p[4], size), max(p[5], size)

    def text(self, now):
        self.flush(False)
        out = [f"userid={self.userid} map-time={self.loading} end={self.end or 'limit'} waited={now - self.start:.0f}s"]
        for port, (n, query, first, last, small, large) in self.ports.items():
            s = f"port={port}:n={n}"
            if n + query:
                s += (f",query={query},first={first - self.start:.0f}s,last={last - self.start:.0f}s,size={small}-{large}")
            out.append(s + (",other" if port in self.others else ""))
        out.append(f"icmp={self.icmp}" + (f" more-ports={self.more}" if self.more else ""))
        return " ".join(out)


class Watch:
    """Pure state machine. feed() returns a Record to start, or None; done() the records that end now."""

    def __init__(self):
        self.players = {}
        self.records = {}       # userid: Record

    def feed(self, line, now):
        m = ROW.match(line)
        if m:
            return self.row(m, now)
        m = ENTERED.search(line)
        if m:
            self.ends(m[1], "entered", now)
            return None
        m = LEFT.search(line)
        if m:
            self.ends(m[1], "left", now)
        return None

    def ends(self, userid, how, now):
        self.players.pop(userid, None)
        r = self.records.get(userid)
        if r and r.end is None:
            r.end = how
            r.stop_at = now if how == "entered" else min(r.stop_at, now + AFTER)

    def row(self, m, now):
        userid, loading, ping, loss, state, address, port = m.groups()
        p = self.players.setdefault(userid, Player())
        p.seen, p.address, p.port = now, address, int(port)
        if state != "spawning":
            self.ends(userid, "entered", now)
            self.players[userid] = p
            p.sample, p.recorded = None, False
            return None
        if p.sample != (ping, loss):
            p.sample, p.since = (ping, loss), now
            return None
        if now - p.since < SILENT or p.recorded or userid in self.records or len(self.records) >= AT_ONCE:
            return None
        try:
            if not ipaddress.IPv4Address(address).is_global:
                return None
        except ValueError:
            return None
        p.recorded = True
        others = {q.port for u, q in self.players.items() if u != userid and q.address == address}
        r = self.records[userid] = Record(userid, address, p.port, loading, others, now)
        return r

    def done(self, now):
        for userid in [u for u, p in self.players.items() if now - p.seen > GONE]:
            self.ends(userid, "gone", now)
        out = [u for u, r in self.records.items() if now >= r.stop_at]
        return [self.records.pop(u) for u in out]


def command(address, interface):
    """tcpdump for one player. -s 60: the headers and the first bytes, which tell a query from a game packet."""
    return ["tcpdump", "-i", interface, "-p", "-n", "-q", "-tt", "-x", "-l", "-s", "60", "-c", str(PACKETS),
            f"src host {address} and (udp dst port {GAME_PORT} or icmp)"]


def interface():
    out = subprocess.run(["ip", "-j", "route", "show", "default"], capture_output=True, text=True, check=True).stdout
    return json.loads(out)[0]["dev"]


def remove():
    """The end of this service: nothing of it stays."""
    subprocess.run(["systemctl", "disable", "titan-load-record.service"], check=False)
    for path in (UNIT, os.path.abspath(__file__)):
        try:
            os.unlink(path)
        except FileNotFoundError:
            pass
    subprocess.run(["systemctl", "daemon-reload"], check=False)
    print("its time is over: unit and file removed", flush=True)


class Lines:
    """Whole lines of a pipe."""

    def __init__(self, pipe, to):
        self.fd, self.to, self.rest = pipe.fileno(), to, b""

    def read(self):
        data = os.read(self.fd, 65536)
        *lines, self.rest = (self.rest + data).split(b"\n")
        for line in lines:
            self.to(line.decode("utf-8", "replace").rstrip("\r"))
        return bool(data)


def main():
    if time.time() >= UNTIL:
        return remove()
    watch, dev, running = Watch(), interface(), {}
    selector = selectors.DefaultSelector()

    def start(line):
        r = watch.feed(line, time.time())
        if r:
            p = subprocess.Popen(command(r.address, dev), stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)
            running[r] = p, Lines(p.stdout, r.feed)
            selector.register(p.stdout, selectors.EVENT_READ, running[r][1])

    def stop(p):
        p.terminate()
        try:
            p.wait(5)
        except subprocess.TimeoutExpired:
            p.kill()
            p.wait()

    journal = subprocess.Popen(["journalctl", "-u", "titan-tf2", "-f", "-n", "0", "-o", "cat"], stdout=subprocess.PIPE)
    selector.register(journal.stdout, selectors.EVENT_READ, Lines(journal.stdout, start))
    print(f"recording silent loads on {dev} until {time.strftime('%Y-%m-%d', time.gmtime(UNTIL))}", flush=True)
    while time.time() < UNTIL:
        for key, _ in selector.select(timeout=1.0):
            if not key.data.read():
                if key.fileobj is journal.stdout:
                    sys.exit("journalctl ended")    # systemd restarts the service
                selector.unregister(key.fileobj)    # tcpdump ended by itself: PACKETS, or it could not start
        for r in watch.done(time.time()):
            p, lines = running.pop(r)
            early = p.poll()
            stop(p)
            if p.stdout in selector.get_map():
                selector.unregister(p.stdout)
            while lines.read():
                pass
            p.stdout.close()
            print(r.text(time.time()) + (f" tcpdump-ended={early}" if early is not None else ""), flush=True)
    for p, _ in running.values():
        stop(p)
    stop(journal)
    remove()


if __name__ == "__main__":
    main()
