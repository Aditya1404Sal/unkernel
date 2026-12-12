# SPDX-License-Identifier: GPL-2.0-or-later
# Copyright (C) 2026 Aditya Salunkhe
# tools/wallpaper.py: each palette draws its pinned bytes (dawn's are 17's light look; the others are 16's and 15's, so
# an edit cannot change a version's image by accident), crop's output from a sample PNG stays pinned, an unknown
# palette stops it, and build.sh draws the looks from version.sh's ANDROID_WALL_LIGHT and ANDROID_WALL_DARK. Every
# palette is drawn at 1440x2560, one at a time: about a minute and a half.
#
#   cd guest/distro/android/tools && python3 -I test_wallpaper.py
import hashlib
import os
import shutil
import struct
import subprocess
import sys
import tempfile
import unittest
import zlib

HERE = os.path.dirname(os.path.abspath(__file__))
ANDROID = os.path.dirname(HERE)
TOOL = os.path.join(HERE, "wallpaper.py")
sys.dont_write_bytecode = True

# The sha256 of `wallpaper.py NAME OUT.png`, in `wallpaper.py names`' order; dawn's is 17's kw-light.png in
# image.json's looks.
PINNED = {
    "dawn": "ec6d273114dc589bbefdab72dfd2b7d582ae94b1877963d050bf901680607276",
    "teal-day": "55c9a92261d88d02e9a5089a688d8cec45dffc508cba5f54eeea28d2164f6d8a",
    "teal-night": "9125fd7e3a4b2bd9a15b3d02272df0122a73058e9119230eb8dfe2ce4013084d",
    "ember-day": "5095a7159c791f21cef0e60e2fdd417946df4e6bbf3a754a69379c5dc4656945",
    "ember-night": "759f066608fafd45cdc3ec39faa7675b5760a5e97be8980a6ec3d28e34c27c76",
    "ocean-night": "aa5d45e4b561606e6aac37ee98ac9fcfda1ef94afef515667ef992e757927e30",
}
# The sha256 of `wallpaper.py crop SAMPLE OUT.png 13 17 330 590`.
CROP = "022c2aff0f896856b0db32e249daa532fbbef6d0c9de0ee4e50c6247abaa054f"


def tool(*args):
    return subprocess.run([sys.executable, "-I", TOOL] + list(args), capture_output=True, text=True)


def sha_file(path):
    with open(path, "rb") as f:
        return hashlib.sha256(f.read()).hexdigest()


def sample_png(path, w=400, h=700):
    """An 8-bit RGBA PNG whose pixels follow from x and y, its rows' filters 0 to 4 in turn."""
    bpp, prev, raw = 4, bytes(w * 4), bytearray()
    for y in range(h):
        line = bytes(v for x in range(w) for v in ((x * 7 + y * 3) & 255, (x * y) & 255, (x ^ y) & 255, (x + y) & 255))
        f = y % 5
        raw.append(f)
        for i in range(len(line)):
            a, b = (line[i - bpp] if i >= bpp else 0), prev[i]
            c = prev[i - bpp] if i >= bpp else 0
            pa, pb, pc = abs(b - c), abs(a - c), abs(a + b - 2 * c)
            paeth = a if pa <= pb and pa <= pc else b if pb <= pc else c
            raw.append((line[i] - (0, a, b, (a + b) // 2, paeth)[f]) & 255)
        prev = line

    def chunk(kind, data):
        return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))
    with open(path, "wb") as o:
        o.write(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 6, 0, 0, 0)) +
                chunk(b"IDAT", zlib.compress(bytes(raw))) + chunk(b"IEND", b""))


class Wallpaper(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp(prefix="wallpaper-")
        self.addCleanup(shutil.rmtree, self.tmp, True)

    def test_names(self):
        r = tool("names")
        self.assertEqual((r.returncode, r.stderr), (0, ""))
        self.assertEqual(r.stdout, " ".join(PINNED) + "\n")

    def test_each_palette_draws_its_pinned_bytes(self):
        for name, want in PINNED.items():
            with self.subTest(name=name):
                out = os.path.join(self.tmp, f"{name}.png")
                r = tool(name, out)
                self.assertEqual((r.returncode, r.stdout, r.stderr), (0, "", ""))
                self.assertEqual(sha_file(out), want)

    def test_crop_output_is_pinned(self):
        src, out = os.path.join(self.tmp, "sample.png"), os.path.join(self.tmp, "crop.png")
        sample_png(src)
        r = tool("crop", src, out, "13", "17", "330", "590")
        self.assertEqual((r.returncode, r.stdout, r.stderr), (0, "", ""))
        self.assertEqual(sha_file(out), CROP)

    def test_an_unknown_palette_stops_it(self):
        for args in (["dusk"], ["Dawn"], ["crop"], ["names"]):
            with self.subTest(args=args):
                out = os.path.join(self.tmp, "out.png")
                r = tool(*args, out)
                self.assertEqual(r.returncode, 1)
                self.assertIn("wallpaper.py PALETTE OUT.png", r.stderr)
                self.assertFalse(os.path.exists(out))

    def test_build_draws_the_looks_from_the_version_keys(self):
        with open(os.path.join(ANDROID, "build.sh")) as f:
            build = f.read().splitlines()
        self.assertIn('wallpaper "$ANDROID_WALL_LIGHT" "$w/kw-light.png"', build)
        self.assertIn('wallpaper "$ANDROID_WALL_DARK" "$w/kw-dark.png"', build)
        # crop: AOSP's default wallpaper's rectangle, as before the version keys
        self.assertEqual([l.strip() for l in build if "wallpaper.py" in l and " crop " in l],
                         ['python3 -I "$tools/wallpaper.py" crop "$work/aosp-wallpaper.png" "$2" 1046 420 1114 1980'])


if __name__ == "__main__":
    unittest.main()
