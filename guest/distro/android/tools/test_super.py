# SPDX-License-Identifier: GPL-2.0-or-later
# Copyright (C) 2026 Aditya Salunkhe
# super.py: --raw reads a raw disk file, and each input kind refuses the other's file.
#
#   cd guest/distro/android/tools && python3 -I test_super.py
import hashlib
import importlib.util
import os
import struct
import subprocess
import sys
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
sys.dont_write_bytecode = True
TOOL = os.path.join(HERE, "super.py")
SECTOR = 512


def run(*args):
    return subprocess.run([sys.executable, "-I", TOOL, *args], capture_output=True, text=True)


def raw_disk(path, super_at, payload):
    """A raw disk: a GPT with one partition named super at sector super_at, and in it liblp geometry and metadata
    with one logical partition `lp` of one linear extent at physical sector 0 of super holding payload."""
    size = 4 << 20
    d = bytearray(size)
    ent = bytearray(128)
    last = size // SECTOR - 40
    struct.pack_into("<QQ", ent, 32, super_at, last)
    ent[0:16] = b"\1" * 16
    ent[56:56 + 10] = "super".encode("utf-16-le")
    table_at = 2
    d[table_at * SECTOR:table_at * SECTOR + 128] = ent
    hdr = bytearray(92)
    hdr[:8] = b"EFI PART"
    struct.pack_into("<QII", hdr, 72, table_at, 1, 128)
    d[SECTOR:SECTOR + 92] = hdr
    base = super_at * SECTOR
    struct.pack_into("<I", d, base + 4096, 0x616C4467)
    ext = struct.pack("<QIQI", len(payload) // SECTOR, 0, 40, 0)
    part = b"lp".ljust(36, b"\0") + struct.pack("<IIII", 0, 0, 1, 0)
    tables = bytearray(240)
    tables[0:len(part)] = part
    tables[100:100 + len(ext)] = ext
    tb = bytes(tables)
    hd = bytearray(256)
    struct.pack_into("<IHHI", hd, 0, 0x414C5030, 10, 0, 256)
    struct.pack_into("<I", hd, 44, len(tb))
    struct.pack_into("<III", hd, 80, 0, 1, len(part))
    struct.pack_into("<III", hd, 92, 100, 1, len(ext))
    hd[48:80] = hashlib.sha256(tb).digest()
    hd[12:44] = hashlib.sha256(bytes(hd[:12]) + bytes(32) + bytes(hd[44:256])).digest()
    meta = base + 4096 + 2 * 4096
    d[meta:meta + 256] = hd
    d[meta + 256:meta + 256 + len(tb)] = tb
    d[base + 40 * SECTOR:base + 40 * SECTOR + len(payload)] = payload
    with open(path, "wb") as f:
        f.write(d)


class Super(unittest.TestCase):
    def test_raw_reads_bytes_at_any_offset(self):
        payload = bytes(range(256)) * 4
        for at in (2048, 2049 + 7):
            with tempfile.TemporaryDirectory() as t:
                disk = os.path.join(t, "d")
                raw_disk(disk, at, payload)
                r = run("--raw", disk, t, "lp")
                self.assertEqual(r.returncode, 0, r.stderr)
                with open(os.path.join(t, "lp.img"), "rb") as f:
                    self.assertEqual(f.read(), payload)

    def test_raw_on_a_qcow2_file_is_refused(self):
        with tempfile.TemporaryDirectory() as t:
            disk = os.path.join(t, "d")
            with open(disk, "wb") as f:
                f.write(b"QFI\xfb" + bytes(200))
            r = run("--raw", disk, t, "lp")
            self.assertNotEqual(r.returncode, 0)
            self.assertIn("qcow2", r.stderr)

    # Passed before --raw existed (super.py refused a non-qcow2 file already); it guards that.
    def test_qcow2_on_a_raw_file_is_refused(self):
        with tempfile.TemporaryDirectory() as t:
            disk = os.path.join(t, "d")
            raw_disk(disk, 2048, bytes(1024))
            r = run(disk, t, "lp")
            self.assertNotEqual(r.returncode, 0)
            self.assertIn("not a qcow2 file", r.stderr)


if __name__ == "__main__":
    unittest.main()
