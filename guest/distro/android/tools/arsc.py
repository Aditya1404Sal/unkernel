#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-2.0-or-later
# Copyright (C) 2026 Aditya Salunkhe
"""A resource overlay's (RRO's) resources.arsc less some of its values, or
with values set (apk.py's arsc: tokens; guest/distro/android/build.sh):

    arsc.py IN OUT EDIT...       IN and OUT: resources.arsc files

    drop:TYPE/NAME             the value in every configuration (the
                               target's own value applies again)
    drop-item:TYPE/NAME=TEXT   an array's string items equal to TEXT (the
                               items after it move up)
    set-item:TYPE/NAME=OLD>NEW an array's string items equal to OLD made
                               NEW, NEW added to the value pool
    set:bool/NAME=true|false   the value in every configuration that has
                               one, or, when the overlay has none, a new
                               default-configuration value (its name added to
                               the key pool, the next entry index)
    set:string/NAME=TEXT       the same for a string (TEXT may be empty),
                               TEXT added to the value pool

A pool string no value names any more is blanked, so the file no longer
holds it; a configuration left with no value goes. Each EDIT must match.
Handles what aapt2 writes for overlays: a UTF-8 value pool with no styles,
dense (32- or 16-bit offsets) and sparse type chunks; set needs a UTF-8 key
pool and a default-configuration chunk of the type.
"""
import struct
import sys

TYPE_STRING = 0x03
TYPE_BOOL = 0x12
NO32, NO16 = 0xFFFFFFFF, 0xFFFF


def pool_read(d, pos, utf8=True):
    """A string pool's strings; utf8: it must be the kind pool_write writes (UTF-8, no styles)."""
    _, hs, size, count, styles, flags, start, _ = struct.unpack_from("<HHIIIIII", d, pos)
    if utf8 and (styles or not flags & 0x100):
        sys.exit("arsc.py: a value pool with styles or UTF-16 strings")
    out = []
    for o in struct.unpack_from(f"<{count}I", d, pos + hs):
        at = pos + start + o
        if flags & 0x100:
            for _ in range(2):                  # UTF-16 length, then UTF-8 length; each 1 or 2 bytes
                n = d[at]
                if n & 0x80:
                    n = ((n & 0x7F) << 8) | d[at + 1]
                    at += 1
                at += 1
            out.append(d[at:at + n].decode("utf-8"))
        else:
            n = struct.unpack_from("<H", d, at)[0]
            if n & 0x8000:
                n = ((n & 0x7FFF) << 16) | struct.unpack_from("<H", d, at + 2)[0]
                at += 2
            out.append(d[at + 2:at + 2 + 2 * n].decode("utf-16-le"))
    return out, flags, size


def pool_write(strs, flags):
    def n8(n):
        return bytes([n]) if n < 0x80 else bytes([0x80 | n >> 8, n & 0xFF])
    data, offs = b"", []
    for s in strs:
        b = s.encode("utf-8")
        offs.append(len(data))
        data += n8(len(s.encode("utf-16-le")) // 2) + n8(len(b)) + b + b"\0"
    data += b"\0" * (-len(data) % 4)
    start = 28 + 4 * len(strs)
    head = struct.pack("<HHIIIIII", 0x0001, 28, start + len(data), len(strs), 0, flags & ~1, start, 0)
    return head + struct.pack(f"<{len(strs)}I", *offs) + data


def entry_len(d, at):
    size, flags = struct.unpack_from("<HH", d, at)
    if flags & 0x08:                            # compact: key, flags (type in the high byte), data
        return 8
    if flags & 0x01:                            # map: header, then count items of 12 bytes
        return size + 12 * struct.unpack_from("<I", d, at + 12)[0]
    return size + 8


def entry_key(e):
    size, flags = struct.unpack_from("<HH", e, 0)
    return size if flags & 0x08 else struct.unpack_from("<I", e, 4)[0]


def entry_strings(e):
    """The pool indices this entry's values name."""
    size, flags = struct.unpack_from("<HH", e, 0)
    if flags & 0x08:
        return [struct.unpack_from("<I", e, 4)[0]] if flags >> 8 == TYPE_STRING else []
    if flags & 0x01:
        n = struct.unpack_from("<I", e, 12)[0]
        return [struct.unpack_from("<I", e, size + 12 * i + 8)[0] for i in range(n)
                if e[size + 12 * i + 7] == TYPE_STRING]
    return [struct.unpack_from("<I", e, size + 4)[0]] if e[size + 3] == TYPE_STRING else []


def type_read(d, pos):
    _, hs, size, tid, flags, _, count, start = struct.unpack_from("<HHIBBHII", d, pos)
    entries = {}                                # index -> entry bytes
    if flags & 0x01:                            # sparse: (index, offset / 4) pairs
        pairs = [struct.unpack_from("<HH", d, pos + hs + 4 * i) for i in range(count)]
    elif flags & 0x02:                          # dense, 16-bit offsets / 4
        pairs = [(i, o) for i, o in enumerate(struct.unpack_from(f"<{count}H", d, pos + hs)) if o != NO16]
    else:
        pairs = [(i, o // 4) for i, o in enumerate(struct.unpack_from(f"<{count}I", d, pos + hs)) if o != NO32]
    for i, o in pairs:
        at = pos + start + 4 * o
        entries[i] = d[at:at + entry_len(d, at)]
    return {"head": d[pos:pos + hs], "id": tid, "flags": flags, "count": count, "entries": entries}


def type_write(t):
    hs, flags, ents = len(t["head"]), t["flags"], t["entries"]
    data, offs = b"", {}
    for i in sorted(ents):
        offs[i] = len(data)
        data += ents[i]
    if flags & 0x01:
        count = len(ents)
        table = b"".join(struct.pack("<HH", i, offs[i] // 4) for i in sorted(ents))
    elif flags & 0x02:
        count = t["count"]
        table = struct.pack(f"<{count}H", *[offs[i] // 4 if i in offs else NO16 for i in range(count)])
    else:
        count = t["count"]
        table = struct.pack(f"<{count}I", *[offs[i] if i in offs else NO32 for i in range(count)])
    table += b"\0" * (-len(table) % 4)
    head = bytearray(t["head"])
    struct.pack_into("<IBBHII", head, 4, hs + len(table) + len(data), t["id"], flags, 0, count, hs + len(table))
    return bytes(head) + table + data


def drop_items(e, keep):
    """A map entry with only the items keep() accepts; array item names (index-numbered) renumbered."""
    size = struct.unpack_from("<H", e, 0)[0]
    n = struct.unpack_from("<I", e, 12)[0]
    items = [e[size + 12 * i:size + 12 * i + 12] for i in range(n)]
    names = [struct.unpack_from("<I", it, 0)[0] for it in items]
    kept = [it for it in items if keep(it)]
    if names == list(range(names[0], names[0] + n)):
        kept = [struct.pack("<I", names[0] + i) + it[4:] for i, it in enumerate(kept)]
    head = bytearray(e[:size])
    struct.pack_into("<I", head, 12, len(kept))
    return bytes(head) + b"".join(kept)


def set_items(e, old, new):
    """A map entry with its string items whose pool index old() accepts naming pool index new."""
    size = struct.unpack_from("<H", e, 0)[0]
    out = bytearray(e)
    for i in range(struct.unpack_from("<I", e, 12)[0]):
        at = size + 12 * i
        if e[at + 7] == TYPE_STRING and old(struct.unpack_from("<I", e, at + 8)[0]):
            struct.pack_into("<I", out, at + 8, new)
    return bytes(out)


def set_value(chunks, types, keys, tname, name, dtype, data):
    """NAME's TNAME value (DTYPE, DATA) set in each configuration that has it, else added to the default
    configuration."""
    if tname not in types:
        sys.exit(f"arsc.py: the overlay has no {tname} type")
    tid = types.index(tname) + 1
    val = struct.pack("<HBBI", 8, 0, dtype, data)
    mine = [c for c in chunks if isinstance(c, dict) and c["id"] == tid]
    n = 0
    for c in mine:
        for i, e in list(c["entries"].items()):
            if keys[entry_key(e)] == name:
                size, flags = struct.unpack_from("<HH", e, 0)
                if flags & 0x08 and flags >> 8 == dtype:         # compact: the value's data in the last 4 bytes
                    c["entries"][i] = e[:4] + val[4:]
                elif not flags & 0x09 and e[size + 3] == dtype:
                    c["entries"][i] = e[:size] + val
                else:
                    sys.exit(f"arsc.py: {tname}/{name} is not a {tname} value")
                n += 1
    if n:
        return n
    default = [c for c in mine if not any(c["head"][24:])]
    spec = [j for j, c in enumerate(chunks) if not isinstance(c, dict) and c[:2] == b"\x02\x02" and c[8] == tid]
    if len(default) != 1 or len(spec) != 1 or default[0]["flags"] & 0x01:
        sys.exit(f"arsc.py: no single dense default {tname} chunk and spec to add {tname}/{name} to")
    if name not in keys:
        keys.append(name)
    s = chunks[spec[0]]
    hs, count = struct.unpack_from("<H", s, 2)[0], struct.unpack_from("<I", s, 12)[0]
    s = bytearray(s[:hs + 4 * count] + b"\0\0\0\0")
    struct.pack_into("<I", s, 4, len(s))
    struct.pack_into("<I", s, 12, count + 1)
    chunks[spec[0]] = bytes(s)
    for c in mine:                              # a sparse chunk lists its entries: the new index is not one
        if c["flags"] & 0x01:
            continue
        if c["count"] != count:
            sys.exit(f"arsc.py: a {tname} chunk of {c['count']} entries, the spec has {count}")
        c["count"] = count + 1
    default[0]["entries"][count] = struct.pack("<HHI", 8, 0, keys.index(name)) + val
    return 1


def edit(arsc, edits):
    _, hs, _, npkg = struct.unpack_from("<HHII", arsc, 0)
    if npkg != 1:
        sys.exit("arsc.py: not one package")
    strs, sflags, ssize = pool_read(arsc, hs)
    pos = hs + ssize
    pkg_hs, pkg_size = struct.unpack_from("<HI", arsc, pos + 2)
    type_off, _, key_off = struct.unpack_from("<III", arsc, pos + 268)
    types = pool_read(arsc, pos + type_off, False)[0]
    keys, kflags, _ = pool_read(arsc, pos + key_off, False)
    nkeys = len(keys)
    chunks, p, key_chunk = [], pos + pkg_hs, None
    while p < pos + pkg_size:
        kind, _, size = struct.unpack_from("<HHI", arsc, p)
        if p == pos + key_off:
            key_chunk = len(chunks)
        chunks.append(type_read(arsc, p) if kind == 0x0201 else arsc[p:p + size])
        p += size
    before = {s for c in chunks if isinstance(c, dict) for e in c["entries"].values() for s in entry_strings(e)}
    done = {x: 0 for x in edits}
    for x in edits:
        verb, _, arg = x.partition(":")
        target, _, text = arg.partition("=")
        tname, _, name = target.partition("/")
        bad_set = verb == "set" and ("=" not in arg or tname not in ("bool", "string") or
                                     tname == "bool" and text not in ("true", "false"))
        old, _, new = text.partition(">")
        bad_item = verb == "set-item" and (not old or not new)
        if verb not in ("drop", "drop-item", "set", "set-item") or not name or verb == "drop" and text or \
                verb == "drop-item" and not text or bad_set or bad_item:
            sys.exit(f"arsc.py: bad edit {x}")
        if verb == "set" and tname == "bool":
            done[x] = set_value(chunks, types, keys, "bool", name, TYPE_BOOL, NO32 if text == "true" else 0)
            continue
        if verb == "set":
            strs.append(text)
            done[x] = set_value(chunks, types, keys, "string", name, TYPE_STRING, len(strs) - 1)
            continue
        for c in chunks:
            if not isinstance(c, dict) or types[c["id"] - 1] != tname:
                continue
            for i, e in list(c["entries"].items()):
                if keys[entry_key(e)] != name:
                    continue
                if verb == "drop":
                    del c["entries"][i]
                    done[x] += 1
                elif verb == "set-item":
                    if new not in strs:
                        strs.append(new)
                    e2 = set_items(e, lambda s: strs[s] == old, strs.index(new))
                    if e2 != e:
                        c["entries"][i] = e2
                        done[x] += 1
                else:
                    new = drop_items(e, lambda it: not (it[7] == TYPE_STRING and strs[struct.unpack_from("<I", it, 8)[0]] == text))
                    if new != e:
                        c["entries"][i] = new
                        done[x] += 1
    for x, n in done.items():
        if not n:
            sys.exit(f"arsc.py: {x} matched nothing")
        print(f"{x}: {n} configuration(s)")
    chunks = [c for c in chunks if not isinstance(c, dict) or c["entries"]]
    after = {s for c in chunks if isinstance(c, dict) for e in c["entries"].values() for s in entry_strings(e)}
    for s in sorted(before - after):
        print(f"blanked pool string {s}: {strs[s]!r}")
        strs[s] = ""
    if len(keys) != nkeys:
        if not kflags & 0x100:
            sys.exit("arsc.py: a new key in a UTF-16 key pool")
        chunks[key_chunk] = pool_write(keys, kflags)
    body = arsc[pos:pos + pkg_hs] + b"".join(type_write(c) if isinstance(c, dict) else c for c in chunks)
    body = body[:4] + struct.pack("<I", len(body)) + body[8:]
    pool = pool_write(strs, sflags)
    return struct.pack("<HHII", 0x0002, hs, hs + len(pool) + len(body), 1) + pool + body


def main():
    if len(sys.argv) < 4:
        sys.exit("usage: arsc.py IN OUT EDIT...")
    data = edit(open(sys.argv[1], "rb").read(), sys.argv[3:])
    with open(sys.argv[2], "wb") as f:
        f.write(data)


if __name__ == "__main__":
    main()
