# SPDX-License-Identifier: GPL-2.0-or-later
# Copyright (C) 2026 Aditya Salunkhe
# chunk-trace.py (read logs -> hot and app chunk sets) and image-remap.py (an image in that chunk order, with the
# chunk map js/core/remap.ts reads), run as their command lines on small temporary files.
#
#   python3 -I guest/tools/test_chunk_remap.py
import hashlib
import json
import os
import shutil
import subprocess
import sys
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
REMAP_TS = os.path.join(HERE, "..", "..", "js", "core", "remap.ts")
CS = 262144
IMG = "/files/distros/android.erofs"


def run(tool, *args):
    return subprocess.run([sys.executable, "-I", os.path.join(HERE, tool), *args], capture_output=True, text=True)


def get(ms, first, last, path=IMG):
    """A serve-local READ_LOG line for a range request of bytes first..last."""
    return f"{ms} GET {path} bytes={first}-{last} {last - first + 1} 206 done+2ms"


def chunk(ms, c, path=IMG):
    return get(ms, c * CS, c * CS + CS - 1, path)


class ChunkTrace(unittest.TestCase):
    def trace(self, d, *logs, flags=()):
        paths = []
        for i, lines in enumerate(logs):
            paths.append(os.path.join(d, f"read{i}.log"))
            with open(paths[-1], "w") as f:
                f.write("".join(line + "\n" for line in lines))
        out = os.path.join(d, "set")
        r = run("chunk-trace.py", *flags, out, *paths)
        self.assertEqual(r.returncode, 0, r.stderr)
        sets = []
        for name in ("hot.txt", "apps.txt"):
            with open(os.path.join(out, name)) as f:
                sets.append([int(x) for x in f.read().split()])
        return sets

    def test_markers_split_hot_and_apps(self):
        with tempfile.TemporaryDirectory() as d:
            hot, apps = self.trace(d, [
                chunk(100, 3), chunk(150, 1), "# hot-end",
                chunk(200, 4), chunk(180, 2), "# apps-end",
                chunk(300, 7),
            ])
            self.assertEqual(hot, [3, 1])
            self.assertEqual(apps, [2, 4])

    def test_a_range_spanning_chunks_marks_each(self):
        with tempfile.TemporaryDirectory() as d:
            hot, apps = self.trace(d, [get(100, 2 * CS - 1, 4 * CS), chunk(120, 9), "# hot-end"])
            self.assertEqual(hot, [1, 2, 3, 4, 9])
            self.assertEqual(apps, [])

    def test_union_of_two_logs_keeps_the_earliest_time(self):
        # Times count from each log's first image read: log 2's chunk 6 (+50) comes before log 1's (+200).
        with tempfile.TemporaryDirectory() as d:
            hot, apps = self.trace(d, [
                chunk(1000, 0), chunk(1100, 5), chunk(1200, 6), "# hot-end", chunk(1300, 8), chunk(1400, 9),
            ], [
                chunk(9000, 0), chunk(9050, 6), chunk(9300, 5), "# hot-end", chunk(9010, 5), chunk(9020, 9), chunk(9350, 8),
            ])
            self.assertEqual(hot, [0, 6, 5])
            self.assertEqual(apps, [9, 8])

    def test_an_app_chunk_hot_in_another_log_is_hot(self):
        with tempfile.TemporaryDirectory() as d:
            hot, apps = self.trace(d, [chunk(0, 1), "# hot-end", chunk(10, 2)], [chunk(0, 3), "# hot-end", chunk(5, 1)])
            self.assertEqual(hot, [1, 3])
            self.assertEqual(apps, [2])

    def test_non_image_lines_are_ignored(self):
        with tempfile.TemporaryDirectory() as d:
            hot, apps = self.trace(d, [
                "66 GET /lineage/v5/gpu.json - 10 404 done+3ms",
                "2132 POST /session - 11 200 done+2ms",
                f"2140 GET {IMG} - 2048 200 done+1ms",
                f"2150 HEAD {IMG} bytes=0-262143 0 206 done+0ms",
                chunk(2160, 4, path="/files/distros/other.erofs"),
                chunk(2170, 5, path=IMG + ".sha256"),
                "# warm",
                chunk(2200, 2),
                "# hot-end",
                f"2300 GET {IMG} bytes={3 * CS}- 262144 206 done+1ms",
                chunk(2400, 6),
            ])
            self.assertEqual(hot, [2])
            self.assertEqual(apps, [6])

    def test_image_gets_it_cannot_read_are_skipped_with_a_warning(self):
        with tempfile.TemporaryDirectory() as d:
            log = os.path.join(d, "read.log")
            with open(log, "w") as f:
                f.write("".join(line + "\n" for line in [
                    chunk(100, 1),
                    f"110 GET {IMG} bytes={2 * CS}- 262144 206 done+1ms",
                    f"120 GET {IMG} bytes=0-10,{4 * CS}-{4 * CS + 10} 22 206 done+1ms",
                    f"130 GET {IMG} - 2048 200 done+1ms",
                    f"140 GET {IMG} bytes=-4096 4096 206 done+1ms",
                    f"150 HEAD {IMG} - 0 200 done+0ms",
                    "# hot-end",
                    chunk(200, 5),
                ]))
            r = run("chunk-trace.py", os.path.join(d, "set"), log)
            self.assertEqual(r.returncode, 0, r.stderr)
            self.assertIn(f"{log}: 4 image GETs without one closed range skipped", r.stderr)
            self.assertIn(f"3: bytes=0-10,{4 * CS}-{4 * CS + 10}", r.stderr)
            with open(os.path.join(d, "set", "hot.txt")) as f:
                self.assertEqual(f.read().split(), ["1"])

    def test_path_flag_picks_the_image(self):
        with tempfile.TemporaryDirectory() as d:
            hot, apps = self.trace(d, [chunk(0, 1), chunk(10, 2, path="/x.img"), "# hot-end", chunk(20, 3, path="/x.img")],
                                   flags=("--path", "/x.img"))
            self.assertEqual(hot, [2])
            self.assertEqual(apps, [3])

    def test_a_log_without_hot_end_is_an_error(self):
        with tempfile.TemporaryDirectory() as d:
            log = os.path.join(d, "read.log")
            with open(log, "w") as f:
                f.write(chunk(0, 1) + "\n" + chunk(10, 2) + "\n")
            r = run("chunk-trace.py", os.path.join(d, "set"), log)
            self.assertNotEqual(r.returncode, 0)
            self.assertIn("# hot-end", r.stderr)
            self.assertFalse(os.path.exists(os.path.join(d, "set", "hot.txt")))


class ImageRemap(unittest.TestCase):
    def run_remap(self, d, n_full, tail, hot, apps):
        """Guest chunk g of a test image is filled with byte g + 1; a short tail of `tail` bytes with 0xee."""
        img, out = os.path.join(d, "android.erofs"), os.path.join(d, "serve", "android.erofs")
        os.mkdir(os.path.dirname(out))
        with open(img, "wb") as f:
            for g in range(n_full):
                f.write(bytes([g + 1]) * CS)
            f.write(b"\xee" * tail)
        for name, s in (("hot.txt", hot), ("apps.txt", apps)):
            with open(os.path.join(d, name), "w") as f:
                f.write("".join(f"{c}\n" for c in s))
        return img, out, run("image-remap.py", img, os.path.join(d, "hot.txt"), os.path.join(d, "apps.txt"), out)

    def remap(self, d, n_full, tail, hot, apps):
        img, out, r = self.run_remap(d, n_full, tail, hot, apps)
        self.assertEqual(r.returncode, 0, r.stderr)
        with open(img, "rb") as f:
            src = f.read()
        with open(out, "rb") as f:
            served_file = f.read()
        with open(out + ".remap.json") as f:
            m = json.load(f)
        return src, served_file, m, out

    def order(self, m):
        """Guest chunks in served order (the inverse of `served`)."""
        inv = [None] * len(m["served"])
        for g, s in enumerate(m["served"]):
            inv[s] = g
        return inv

    def test_served_chunk_holds_guest_chunk(self):
        with tempfile.TemporaryDirectory() as d:
            src, out, m, _ = self.remap(d, 8, 1000, hot=[5, 2], apps=[7])
            self.assertEqual(len(out), len(src))
            self.assertEqual(m["chunkSize"], CS)
            for g, s in enumerate(m["served"]):
                self.assertEqual(out[s * CS:s * CS + CS], src[g * CS:g * CS + CS], f"guest chunk {g}")

    def test_order_is_chunk_0_hot_apps_then_the_rest(self):
        with tempfile.TemporaryDirectory() as d:
            _, _, m, _ = self.remap(d, 10, 0, hot=[6, 0, 3, 6], apps=[3, 9, 1])
            self.assertEqual(self.order(m), [0, 6, 3, 9, 1, 2, 4, 5, 7, 8])

    def test_front_and_apps_counts(self):
        with tempfile.TemporaryDirectory() as d:
            _, _, m, _ = self.remap(d, 10, 0, hot=[6, 0, 3], apps=[3, 9, 1])
            self.assertEqual(m["front"], 3 * CS)
            self.assertEqual(m["apps"], 2 * CS)

    def test_json_names_the_image_the_guest_sees(self):
        with tempfile.TemporaryDirectory() as d:
            src, out, m, _ = self.remap(d, 6, 1000, hot=[4, 2], apps=[5])
            self.assertEqual(m["imageSha256"], hashlib.sha256(src).hexdigest())
            self.assertNotEqual(m["imageSha256"], hashlib.sha256(out).hexdigest())

    def test_short_last_chunk_stays_last(self):
        with tempfile.TemporaryDirectory() as d:
            src, out, m, _ = self.remap(d, 4, 1000, hot=[4, 2], apps=[4, 1])
            self.assertEqual(m["served"][4], 4)
            self.assertEqual(self.order(m), [0, 2, 1, 3, 4])
            self.assertEqual(m["front"], 2 * CS)
            self.assertEqual(m["apps"], 1 * CS)
            self.assertEqual(out[4 * CS:], src[4 * CS:])

    def test_a_chunk_past_the_image_is_an_error(self):
        with tempfile.TemporaryDirectory() as d:
            _, out, r = self.run_remap(d, 4, 0, hot=[4], apps=[])
            self.assertNotEqual(r.returncode, 0)
            self.assertIn("past", r.stderr)
            self.assertFalse(os.path.exists(out))

    @unittest.skipUnless(shutil.which("node"), "needs node")
    def test_the_map_passes_check_chunk_map(self):
        with tempfile.TemporaryDirectory() as d:
            _, _, _, out = self.remap(d, 6, 1000, hot=[3, 6, 5], apps=[1])
            script = ("const { checkChunkMap } = await import(process.argv[1]);"
                      "const { readFileSync, statSync } = await import('node:fs');"
                      "const m = JSON.parse(readFileSync(process.argv[2] + '.remap.json', 'utf8'));"
                      "console.log(checkChunkMap({ chunkSize: m.chunkSize, served: Uint32Array.from(m.served) },"
                      " statSync(process.argv[2]).size) ?? 'ok');")
            r = subprocess.run(["node", "--input-type=module", "-e", script, os.path.abspath(REMAP_TS), out],
                               capture_output=True, text=True)
            self.assertEqual(r.returncode, 0, r.stderr)
            self.assertEqual(r.stdout.strip(), "ok")


if __name__ == "__main__":
    unittest.main()
