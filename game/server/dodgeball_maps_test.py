#!/usr/bin/env python3
"""dodgeball_maps.py on a made up plugin that has only the map check.

    python3 game/server/dodgeball_maps_test.py
"""
import os, struct, tempfile, unittest, zlib

import dodgeball_maps as dm

CHECK = [138, 0, 4, dm.PUSH_ADR, -64, dm.SYSREQ_N, 41, 3, dm.ZERO_ALT, dm.EQ, 44, 64, 48]


def plugin(cells, packed=1):
    names = b".code\0.data\0"
    code = struct.pack("<IBBHII", 4 * len(cells), 4, 13, 0, 0, 16) + struct.pack(f"<{len(cells)}i", *cells)
    data = struct.pack("<III", 12, 64, 12) + b"abc\0tfdb_\0\0\0"
    at = 24 + 24
    start = at + len(names)
    table = struct.pack("<6I", 0, start, len(code), 6, start + len(code), len(data))
    body = code + data
    size = start + len(body)
    body = zlib.compress(body) if packed else body
    return struct.pack(dm.HEAD, dm.MAGIC, 0x0101, packed, start + len(body), size, 2, at, start) + table + names + body


class DodgeballMaps(unittest.TestCase):
    def run_on(self, raw):
        with tempfile.TemporaryDirectory() as folder:
            old, new = os.path.join(folder, "old"), os.path.join(folder, "new")
            with open(old, "wb") as f:
                f.write(raw)
            code = dm.main(old, new)
            if not os.path.exists(new):
                return code, None
            with open(new, "rb") as f:
                return code, f.read()

    def test_changes_only_the_check(self):
        for packed in (0, 1):
            raw = plugin(CHECK, packed)
            code, new = self.run_on(raw)
            self.assertEqual(code, 0)
            before, after = dm.unpack(raw), dm.unpack(new)
            self.assertEqual(len(before), len(after))
            self.assertEqual(struct.unpack_from("<I", new, 7)[0], len(new))
            wanted = CHECK[:8] + [dm.ADD_C, 1] + CHECK[10:]
            self.assertEqual(after[24:], dm.unpack(plugin(wanted, packed))[24:])

    def test_a_second_time_does_nothing(self):
        _, new = self.run_on(plugin(CHECK))
        self.assertEqual(self.run_on(new), (3, None))

    def test_another_plugin_is_left_alone(self):
        self.assertEqual(self.run_on(plugin([138, 0, 4, 48, 0, 0, 0, 0, 0, 0, 0, 0])), (1, None))
        self.assertEqual(self.run_on(plugin(CHECK[:8] + [11, 1] + CHECK[10:])), (1, None))
        self.assertEqual(self.run_on(b"no plugin, but long enough for a head"), (1, None))


if __name__ == "__main__":
    unittest.main()
