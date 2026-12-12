#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-2.0-or-later
# Copyright (C) 2026 Aditya Salunkhe
"""The logical partitions of an Android disk in a qcow2 file, each as the raw
file system image a loop device mounts (guest/distro/android/build.sh):

    super.py [--raw] DISK OUTDIR NAME...

With --raw DISK is a raw disk file (a file with qcow2's magic is refused);
otherwise a qcow2 file, which a raw file is not. DISK.qcow2: qcow2 version 2 or 3, no backing file, no encryption, zlib
compression. Its GPT (512-byte sectors) has a partition named super, the
dynamic partitions' container; its liblp metadata (slot 0, checksums
checked) lists the logical partitions. Each NAME goes to OUTDIR/NAME.img,
sparse (all-zero 64 KiB blocks are not written). A NAME the metadata does
not have, an extent on another block device or an extent type other than
linear and zero fails.
"""
import hashlib
import os
import struct
import sys
import zlib

SECTOR = 512
BLOCK = 1 << 16


def die(msg):
    sys.exit(f"super.py: {msg}")


class Qcow2:
    """Reads of the guest disk a qcow2 file holds: allocated, compressed and
    zero clusters, unallocated ones as zeros."""

    def __init__(self, path):
        self.f = open(path, "rb")
        h = self.f.read(112)
        magic, version, bfo, _, cbits, self.size, crypt, l1n, l1off = struct.unpack(">IIQIIQIIQ", h[:48])
        if magic != 0x514649FB:
            die(f"{path}: not a qcow2 file")
        if bfo or crypt:
            die(f"{path}: a backing file or encryption")
        if version >= 3:
            incompat = struct.unpack(">Q", h[72:80])[0]
            hlen = struct.unpack(">I", h[100:104])[0]
            if incompat & ~1:                   # bit 0, dirty, does not matter for reading
                die(f"{path}: incompatible features {incompat:#x}")
            if hlen > 104 and h[104]:
                die(f"{path}: compression type {h[104]} (zlib only)")
        self.cbits, self.cs = cbits, 1 << cbits
        self.l2n = self.cs // 8
        self.f.seek(l1off)
        self.l1 = struct.unpack(f">{l1n}Q", self.f.read(8 * l1n))
        self.l2 = {}

    def cluster(self, n):
        """Guest cluster n's bytes (cs of them)."""
        i, j = divmod(n, self.l2n)
        l2off = self.l1[i] & 0x00FFFFFFFFFFFE00 if i < len(self.l1) else 0
        if not l2off:
            return bytes(self.cs)
        if i not in self.l2:
            self.f.seek(l2off)
            self.l2 = {i: struct.unpack(f">{self.l2n}Q", self.f.read(self.cs))}
        e = self.l2[i][j]
        if e & (1 << 62):                       # compressed: host offset and sector count in the low bits
            x = 62 - (self.cbits - 8)
            off = e & ((1 << x) - 1)
            nsec = ((e >> x) & ((1 << (self.cbits - 8)) - 1)) + 1
            self.f.seek(off)
            data = zlib.decompressobj(-12).decompress(self.f.read(nsec * SECTOR - (off & (SECTOR - 1))), self.cs)
            if len(data) != self.cs:
                die(f"cluster {n}: {len(data)} bytes after decompression")
            return data
        if e & 1:                               # zero flag (version 3)
            return bytes(self.cs)
        host = e & 0x00FFFFFFFFFFFE00
        if not host:
            return bytes(self.cs)
        self.f.seek(host)
        return self.f.read(self.cs)

    def read(self, off, n):
        out = bytearray()
        while n > 0:
            c, at = divmod(off, self.cs)
            part = self.cluster(c)[at:at + n]
            out += part
            off += len(part)
            n -= len(part)
        return bytes(out)


class Raw:
    """The same reads of a raw disk file."""

    def __init__(self, path):
        self.f = open(path, "rb")
        if self.f.read(4) == b"QFI\xfb":
            die(f"{path}: a qcow2 file, not a raw disk")

    def read(self, off, n):
        self.f.seek(off)
        return self.f.read(n)


def gpt_partition(disk, want):
    """(first byte, size) of the GPT partition named want."""
    h = disk.read(SECTOR, 92)
    if h[:8] != b"EFI PART":
        die("no GPT")
    pstart, n, esz = struct.unpack_from("<QII", h, 72)
    table = disk.read(pstart * SECTOR, n * esz)
    for i in range(n):
        e = table[i * esz:(i + 1) * esz]
        if e[:16] == bytes(16):
            continue
        first, last = struct.unpack_from("<QQ", e, 32)
        if e[56:128].decode("utf-16-le").rstrip("\0") == want:
            return first * SECTOR, (last - first + 1) * SECTOR
    die(f"no GPT partition {want}")


def logical_partitions(disk, base):
    """{name: [(sectors, type, physical sector)]} from the liblp metadata of
    the super partition at byte base (slot 0)."""
    g = disk.read(base + 4096, 4096)
    if struct.unpack_from("<I", g)[0] != 0x616C4467:
        die("no liblp geometry in super")
    meta = base + 4096 + 2 * 4096               # reserved bytes, the geometry and its backup
    hd = disk.read(meta, 256)
    magic, major, minor, hsize = struct.unpack_from("<IHHI", hd)
    if magic != 0x414C5030:
        die("no liblp metadata header in super")
    if hashlib.sha256(hd[:12] + bytes(32) + hd[44:hsize]).digest() != hd[12:44]:
        die("the liblp metadata header's checksum does not match")
    tsize = struct.unpack_from("<I", hd, 44)[0]
    tb = disk.read(meta + hsize, tsize)
    if hashlib.sha256(tb).digest() != hd[48:80]:
        die("the liblp metadata tables' checksum does not match")

    def table(at):
        off, count, size = struct.unpack_from("<III", hd, at)
        return [tb[off + i * size:off + (i + 1) * size] for i in range(count)]
    extents = [struct.unpack_from("<QIQI", e) for e in table(92)]
    parts = {}
    for p in table(80):
        name = p[:36].rstrip(b"\0").decode()
        _, first, count, _ = struct.unpack_from("<IIII", p, 36)
        ex = extents[first:first + count]
        for _, kind, _, source in ex:
            if kind not in (0, 1) or kind == 0 and source != 0:
                die(f"{name}: an extent of type {kind} on block device {source}")
        parts[name] = [(n, kind, data) for n, kind, data, _ in ex]
    return parts


def main():
    a = sys.argv[1:]
    raw = a[:1] == ["--raw"]
    if raw:
        a = a[1:]
    if len(a) < 3:
        die("usage: super.py [--raw] DISK OUTDIR NAME...")
    disk, outdir, names = (Raw if raw else Qcow2)(a[0]), a[1], a[2:]
    base, size = gpt_partition(disk, "super")
    parts = logical_partitions(disk, base)
    for name in names:
        if name not in parts:
            die(f"no logical partition {name} (super has {' '.join(sorted(parts))})")
        path = os.path.join(outdir, name + ".img")
        total = sum(n for n, _, _ in parts[name]) * SECTOR
        data = 0
        with open(path, "wb") as o:
            o.truncate(total)
            pos = 0
            for n, kind, at in parts[name]:
                left = n * SECTOR
                src = base + at * SECTOR
                if src + left > base + size and kind == 0:
                    die(f"{name}: an extent beyond super")
                while left:
                    b = disk.read(src, min(BLOCK, left)) if kind == 0 else b""
                    k = len(b) if kind == 0 else min(BLOCK, left)
                    if b and b.count(0) != len(b):
                        o.seek(pos)
                        o.write(b)
                        data += len(b)
                    pos += k
                    src += k
                    left -= k
        print(f"{name}: {total} B ({data} B of data)")


main()
