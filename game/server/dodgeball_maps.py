#!/usr/bin/env python3
"""Dodgeball on Workshop maps (titantf/titan#4086).

    python3 -I dodgeball_maps.py <tf2_dodgeball.smx> <new file>

The plugin has no source here. It sends rockets only when the map's name starts with
"tfdb_", and TF2 names a Workshop map "workshop/tfdb_x.ugc123", so there it did nothing.
The check is `StrContains(map, "tfdb_") == 0`; it becomes `StrContains(map, "tfdb_") + 1`,
which is true wherever "tfdb_" is in the name. Two instructions of the same length change.
Exit 0: the new file is written. Exit 3: the plugin has the change already. Exit 1: another plugin.
"""
import struct, sys, zlib

HEAD = "<IHBIIBII"  # magic, version, compression, size on disk, size, sections, names, start of the packed part
MAGIC = 0x53504646
PUSH_ADR, SYSREQ_N, ZERO_ALT, EQ, ADD_C = 133, 135, 90, 95, 87


def unpack(raw):
    magic, _, packed, disk, _, _, _, start = struct.unpack_from(HEAD, raw)
    if magic != MAGIC:
        raise ValueError("not a SourceMod plugin")
    return raw[:start] + zlib.decompress(raw[start:disk]) if packed else raw


def sections(data):
    count, names = struct.unpack_from("<BI", data, 15)
    for i in range(count):
        name, at, size = struct.unpack_from("<III", data, 24 + 12 * i)
        yield data[names + name:data.index(b"\0", names + name)].decode(), (at, size)


def change(data):
    """The plugin with the change, or None when it has it. ValueError: the check is not there."""
    parts = dict(sections(data))
    at = parts[".data"][0]
    at += struct.unpack_from("<I", data, at + 8)[0]
    text = data.index(b"tfdb_\0", at) - at
    at = parts[".code"][0]
    size, start = struct.unpack_from("<I", data, at)[0], struct.unpack_from("<I", data, at + 12)[0]
    code = struct.unpack_from(f"<{size // 4}i", data, at + start)
    found = [i for i in range(len(code) - 8)
             if code[i] == text and code[i + 1] == PUSH_ADR and code[i + 3] == SYSREQ_N and code[i + 5] == 3]
    if len(found) != 1:
        raise ValueError("the map check is not in this plugin")
    cell = found[0] + 6
    if code[cell:cell + 2] == (ADD_C, 1):
        return None
    if code[cell:cell + 2] != (ZERO_ALT, EQ):
        raise ValueError("the map check is another one")
    new = bytearray(data)
    struct.pack_into("<2i", new, at + start + 4 * cell, ADD_C, 1)
    return bytes(new)


def pack(raw, data):
    """`data` packed the way `raw` was."""
    magic, version, packed, _, size, count, names, start = struct.unpack_from(HEAD, raw)
    body = zlib.compress(data[start:], 9) if packed else data[start:]
    head = struct.pack(HEAD, magic, version, packed, start + len(body), size, count, names, start)
    return head + data[len(head):start] + body


def main(old, new):
    with open(old, "rb") as f:
        raw = f.read()
    try:
        data = change(unpack(raw))
    except (ValueError, KeyError, struct.error, zlib.error) as error:
        print(f"{old}: {error}")
        return 1
    if data is None:
        return 3
    with open(new, "wb") as f:
        f.write(pack(raw, data))
    return 0


if __name__ == "__main__":
    sys.exit(main(*sys.argv[1:]))
