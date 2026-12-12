# SPDX-License-Identifier: GPL-2.0-or-later
# Copyright (C) 2026 Aditya Salunkhe
# patch-bins.py: the tables by release (17 is v9's), the listing, the checks, and the old bytes of the 15 and 16
# inputs when the images folder is there.
#
#   cd guest/distro/android/tools && python3 -I test_patch_bins.py
import hashlib
import importlib.util
import json
import os
import subprocess
import sys
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
sys.dont_write_bytecode = True
spec = importlib.util.spec_from_file_location("patch_bins", os.path.join(HERE, "patch-bins.py"))
pb = importlib.util.module_from_spec(spec)
spec.loader.exec_module(pb)
TOOL = os.path.join(HERE, "patch-bins.py")
IMAGES = os.path.expanduser("~/Desktop/android-unkernel/images")

# Copied from v9's patch-bins.py.
V9 = {
    "init": ("ef7d05700655bd142715564f7c456f0febce0a06ed6cab5a933c5a49af0bea20",
             [(0x10A844, "c0040054", "26000014"), (0x127894, "20010054", "09000014")]),
    "netbpfload": ("826016e6a73d1d55f5185e56d5eb79c13d6c1283a790838a6d6d566495dcc18e",
                   [(0xA7D4, "a1010054", "0d000014"), (0xE5C0, "f6080035", "47000014"),
                    (0x97CC, "01220054", "1f2003d5"), (0xF274, "fa93881a", "fa031f2a")]),
    "libandroid_runtime": ("7b64f17d321f9f7e968a199e482e6f7452e88e12db2e51481f32d0bcc2711e82",
                           [(0x1C5A20, "e0031f2a", "20008052")]),
    "libmeminfo": ("336257415f5caea904eadf8bac8ef1e0d0e07ec498ac523163f18de893cd5284",
                   [(0x15148, "e0110094", "1f2003d5"), (0x15D04, "f10e0094", "1f2003d5")]),
}
V9_LIST = ('["init@0x10a844", "init@0x127894", "netbpfload@0xa7d4", "netbpfload@0xe5c0", "netbpfload@0x97cc", '
           '"netbpfload@0xf274", "libmeminfo@0x15148", "libmeminfo@0x15d04", "libandroid_runtime@0x1c5a20"]')


def run(*args):
    return subprocess.run([sys.executable, "-I", TOOL, *args], capture_output=True, text=True)


def read(p):
    with open(p, "rb") as f:
        return f.read()


def image(rel, name):
    p = os.path.join(IMAGES, f"x{rel}", "bin", name + (".so" if name.startswith("lib") else ""))
    return p if os.path.exists(p) else None


class PatchBins(unittest.TestCase):
    def test_17_table_is_v9s(self):
        self.assertEqual(pb.TABLES["17"], V9)

    def test_list_17_is_v9s_output(self):
        for extra in ([], ["--release", "17"]):
            r = run("--list", *extra, "init", "netbpfload", "libmeminfo", "libandroid_runtime")
            self.assertEqual(r.returncode, 0, r.stderr)
            self.assertEqual(r.stdout.strip(), V9_LIST)

    def test_old_bytes_at_offsets(self):
        found = 0
        for rel in ("15", "16"):
            for name, (_, edits) in pb.TABLES[rel].items():
                p = image(rel, name)
                if not p:
                    continue
                found += 1
                d = read(p)
                for at, old, _ in edits:
                    self.assertEqual(d[at:at + 4].hex(), old, f"{rel} {name} {at:#x}")
        if not found:
            self.skipTest("no images folder")

    def test_table_sha256_is_the_input_files(self):
        found = 0
        for rel in ("15", "16"):
            for name, (want, _) in pb.TABLES[rel].items():
                p = image(rel, name)
                if not p:
                    continue
                found += 1
                self.assertEqual(hashlib.sha256(read(p)).hexdigest(), want, f"{rel} {name}")
        if not found:
            self.skipTest("no images folder")

    def test_16_libandroid_servers_patched(self):
        p = image("16", "libandroid_servers")
        if not p:
            self.skipTest("no images folder")
        with tempfile.TemporaryDirectory() as t:
            out = os.path.join(t, "o")
            r = run("--release", "16", "libandroid_servers", p, out)
            self.assertEqual(r.returncode, 0, r.stderr)
            self.assertEqual(read(out)[0xB2DD4:0xB2DD8].hex(), "20008052")

    def test_other_sha256_names_the_release(self):
        with tempfile.TemporaryDirectory() as t:
            src = os.path.join(t, "i")
            open(src, "wb").write(b"x" * 100)
            r = run("--release", "16", "init", src, os.path.join(t, "o"))
            self.assertNotEqual(r.returncode, 0)
            self.assertIn("16", r.stderr)
            self.assertIn("sha256", r.stderr)

    def test_release_18_stops(self):
        r = run("--release", "18", "--list", "init")
        self.assertNotEqual(r.returncode, 0)
        self.assertIn("18", r.stderr)

    def test_name_not_in_a_release_stops(self):
        r = run("--release", "16", "--list", "libandroid_runtime")
        self.assertNotEqual(r.returncode, 0)


if __name__ == "__main__":
    unittest.main()
