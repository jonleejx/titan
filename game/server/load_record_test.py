#!/usr/bin/env python3
"""load-record.py: when a record starts and ends, and what it says (titantf/titan#5270). The players are made up.

    python3 game/server/load_record_test.py
"""
import importlib.util, os, sys, unittest

HERE = os.path.dirname(os.path.abspath(__file__))
sys.dont_write_bytecode = True
spec = importlib.util.spec_from_file_location("load_record", os.path.join(HERE, "load-record.py"))
lr = importlib.util.module_from_spec(spec)
spec.loader.exec_module(lr)

ADDRESS = "8.8.4.4"


def row(ping=223, loss=52, state="spawning", userid=58, port=4307, address=ADDRESS, name="Some \"one\" 1"):
    return f'#    {userid} "{name}"   [U:1:123]     00:43      {ping}   {loss} {state} {address}:{port}'


def packet(at, port, size, first="0100 0000"):
    """What tcpdump -q -tt -x prints for one packet."""
    return [f"{at:.6f} IP {ADDRESS}.{port} > 10.0.0.4.27015: UDP, length {size}",
            "\t0x0000:  4500 002c 0000 4000 7411 0000 0808 0404",
            f"\t0x0010:  0a00 0004 e6e9 6987 0018 0000 {first}", "\t0x0020:  0000 0000"]


class LoadRecord(unittest.TestCase):
    def silent(self, watch, **more):
        self.assertIsNone(watch.feed(row(**more), 1000.0))
        return watch.feed(row(**more), 1030.7)

    def test_a_silent_load_starts_one_record(self):
        w = lr.Watch()
        r = self.silent(w)
        self.assertEqual((r.userid, r.address, r.port), ("58", ADDRESS, 4307))
        self.assertIsNone(w.feed(row(), 1061.4))

    def test_a_load_that_answers_starts_none(self):
        w = lr.Watch()
        for i in range(6):
            self.assertIsNone(w.feed(row(ping=200 + i), 1000.0 + 30.7 * i))

    def test_two_status_lines_close_together_are_no_silence(self):
        w = lr.Watch()
        w.feed(row(), 1000.0)
        self.assertIsNone(w.feed(row(), 1006.0))

    def test_others_start_none(self):
        for more in ({"state": "active"}, {"address": "10.1.2.3"}, {"address": "999.1.1.1"}, {"address": "1.2.3"}):
            self.assertIsNone(self.silent(lr.Watch(), **more), more)
        w = lr.Watch()
        bot = '#   1970 "Scout"          BOT                                     active'
        self.assertIsNone(w.feed(bot, 1000.0))
        self.assertEqual(w.players, {})

    def test_the_next_load_of_the_same_player_counts_again(self):
        w = lr.Watch()
        self.silent(w)
        w.feed('L 01/01/2027 - 12:00:00: "a<58><[U:1:123]><>" entered the game', 1040.0)
        self.assertEqual([r.end for r in w.done(1040.0)], ["entered"])
        self.assertIsNone(w.feed(row(state="active", loss=0), 1060.0))
        self.assertIsNone(w.feed(row(), 2000.0))
        self.assertIsNotNone(w.feed(row(), 2030.7))

    def test_a_drop_is_followed_for_a_while(self):
        w = lr.Watch()
        self.silent(w)
        w.feed('L 01/01/2027 - 12:00:00: "a<58><[U:1:123]><>" disconnected (reason "a timed out")', 1290.0)
        self.assertEqual(w.done(1290.0 + lr.AFTER - 1), [])
        self.assertEqual([r.end for r in w.done(1290.0 + lr.AFTER)], ["left"])

    def test_every_record_ends(self):
        w = lr.Watch()
        self.silent(w)
        for t in range(1031, 1031 + int(lr.LONGEST) - 1, 30):
            w.feed(row(), float(t))
            self.assertEqual(w.done(float(t)), [])
        self.assertEqual(len(w.done(1031 + lr.LONGEST)), 1)
        self.assertEqual(w.records, {})

    def test_no_more_than_a_few_at_once(self):
        w = lr.Watch()
        got = [self.silent(w, userid=u, port=4000 + u) for u in range(lr.AT_ONCE + 2)]
        self.assertEqual(sum(r is not None for r in got), lr.AT_ONCE)

    def test_the_result_line(self):
        w = lr.Watch()
        w.feed(row(userid=60, port=27005, state="active"), 1000.0)
        r = self.silent(w)
        lines = packet(1091.7, 59113, 16) + packet(1100.7, 59113, 40) + packet(1110.7, 59113, 25, "ffff ffff") \
            + packet(1111.7, 27005, 60) + [f"1120.5 IP {ADDRESS} > 10.0.0.4: ICMP {ADDRESS} udp port 4307 unreachable, length 60"]
        for line in lines:
            r.feed(line)
        r.end = "left"
        text = r.text(1330.7)
        self.assertEqual(text, "userid=58 map-time=00:43 end=left waited=300s port=4307:n=0 "
                               "port=59113:n=2,query=1,first=61s,last=80s,size=16-40 "
                               "port=27005:n=1,query=0,first=81s,last=81s,size=60-60,other icmp=1")
        self.assertNotIn(ADDRESS, text)

    def test_nothing_came(self):
        r = self.silent(lr.Watch())
        self.assertIn("end=limit waited=10s port=4307:n=0 icmp=0", r.text(1040.7))

    def test_only_headers_of_one_address(self):
        c = lr.command(ADDRESS, "eth0")
        self.assertEqual(c[-1], "src host 8.8.4.4 and (udp dst port 27015 or icmp)")
        self.assertEqual(c[c.index("-s") + 1], "60")
        self.assertNotIn("-w", c)


if __name__ == "__main__":
    unittest.main()
