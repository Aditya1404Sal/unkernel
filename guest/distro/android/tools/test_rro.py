# SPDX-License-Identifier: GPL-2.0-or-later
# Copyright (C) 2026 Aditya Salunkhe
# rro.py: --sdk N replaces the overlay's sdk, and 37 (deskclock.xml's) gives the same bytes as no flag.
#
#   cd guest/distro/android/tools && python3 -I test_rro.py
import os
import subprocess
import sys
import tempfile
import unittest
import zipfile

HERE = os.path.dirname(os.path.abspath(__file__))
sys.dont_write_bytecode = True
TOOL = os.path.join(HERE, "rro.py")
SRC = os.path.join(HERE, "..", "overlays", "deskclock.xml")


def run(out, *args):
    return subprocess.run([sys.executable, "-I", TOOL, *args, SRC, out], capture_output=True, text=True)


def entries(path):
    with zipfile.ZipFile(path) as z:
        return {n: z.read(n) for n in z.namelist()}


class Rro(unittest.TestCase):
    def test_sdk_37_is_the_default(self):
        with tempfile.TemporaryDirectory() as t:
            a, b = os.path.join(t, "a.apk"), os.path.join(t, "b.apk")
            self.assertEqual(run(a).returncode, 0)
            r = run(b, "--sdk", "37")
            self.assertEqual(r.returncode, 0, r.stderr)
            self.assertEqual(open(a, "rb").read(), open(b, "rb").read())

    def test_sdk_35_changes_only_the_manifest_sdk(self):
        with tempfile.TemporaryDirectory() as t:
            a, b = os.path.join(t, "a.apk"), os.path.join(t, "b.apk")
            self.assertEqual(run(a, "--sdk", "37").returncode, 0)
            r = run(b, "--sdk", "35")
            self.assertEqual(r.returncode, 0, r.stderr)
            ea, eb = entries(a), entries(b)
            self.assertEqual(ea["resources.arsc"], eb["resources.arsc"])
            ma, mb = ea["AndroidManifest.xml"], eb["AndroidManifest.xml"]
            self.assertEqual(len(ma), len(mb))
            diff = [i for i in range(len(ma)) if ma[i] != mb[i]]
            # minSdkVersion and targetSdkVersion: two little-endian ints, 37 -> 35
            self.assertEqual(len(diff), 2)
            for i in diff:
                self.assertEqual((ma[i], mb[i]), (37, 35))


if __name__ == "__main__":
    unittest.main()
