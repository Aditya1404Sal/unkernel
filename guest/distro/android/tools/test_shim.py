# SPDX-License-Identifier: GPL-2.0-or-later
# Copyright (C) 2026 Aditya Salunkhe
# release.sh, the android build's choice of release: 17's print equals testdata/release-17.txt (the inputs, lists and
# rootfs files of the build before the split, plus its dark wallpaper, ocean night), bad names and deltas stop it, the bisect switches still replace the
# lists, only version.sh picks the wallpapers, kw-init's data folder is a compile-time define, and the redroid family
# is an empty slot. Runs release.sh with /bin/bash (macOS's 3.2 included).
#
#   python3 -I guest/distro/android/tools/test_shim.py
import os
import shutil
import subprocess
import sys
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
ANDROID = os.path.dirname(HERE)
RELEASE = os.path.join(ANDROID, "release.sh")
GOLDEN = os.path.join(HERE, "testdata", "release-17.txt")
FAMILY_STEPS = ["family_input", "family_capex", "family_apex_put", "family_patches", "family_labels"]
sys.dont_write_bytecode = True


def env(**kw):
    """The caller's environment without the build's own variables, then kw."""
    e = {k: v for k, v in os.environ.items() if not k.startswith(("ANDROID_", "KW_ANDROID_"))}
    e.update(kw)
    return e


def run(args, cwd=ANDROID, **kw):
    return subprocess.run(["/bin/bash"] + args, cwd=cwd, env=env(**kw), capture_output=True, text=True)


class Shim(unittest.TestCase):
    def setUp(self):
        with open(GOLDEN) as f:
            self.golden = f.read()

    def fixture(self, lines):
        """A versions folder whose release t is 17 changed by `lines` (shell assignments after 17's version.sh)."""
        d = tempfile.mkdtemp(prefix="shim-")
        self.addCleanup(shutil.rmtree, d, True)
        os.mkdir(os.path.join(d, "t"))
        v17 = os.path.join(ANDROID, "versions", "17")
        with open(os.path.join(d, "t", "version.sh"), "w") as f:
            f.write(f'. "{v17}/version.sh"\n' + "".join(f"{l}\n" for l in lines))
        for n in ("restore-files", "warm-files", "apk-edits"):
            shutil.copy(os.path.join(v17, n), os.path.join(d, "t", n))
        return d

    def assertStops(self, r, *words):
        self.assertEqual(r.returncode, 1, r.stderr)
        self.assertEqual(r.stdout, "")
        self.assertTrue(r.stderr.startswith("android: "), r.stderr)
        for w in words:
            self.assertIn(w, r.stderr)

    def test_17_is_v9(self):
        """Everything but the wallpaper pair is v9's; 17's dark wallpaper is ocean night (light stays dawn)."""
        r = run(["release.sh", "--print"])
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertEqual(r.stderr, "")
        self.assertEqual(r.stdout, self.golden)
        self.assertIn("wall_light=dawn\nwall_dark=ocean-night\n", self.golden)
        v9 = [l for l in self.golden.splitlines() if not l.startswith("wall_")]
        self.assertEqual([l for l in r.stdout.splitlines() if not l.startswith("wall_")], v9)

    def test_17_named(self):
        r = run([RELEASE, "--print"], cwd="/", ANDROID_RELEASE="17")
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertEqual(r.stdout, self.golden)

    def test_release_names_refused(self):
        self.assertStops(run(["release.sh", "--print"], ANDROID_RELEASE="99"), "no versions/99/version.sh")
        for name in ("../17", "1 7", "", "17/", "Seventeen"):
            with self.subTest(name=name):
                self.assertStops(run(["release.sh", "--print"], ANDROID_RELEASE=name), "not a release name")

    def test_trim_deltas_checked(self):
        cases = [
            (['TRIM_DROP="product/app/Jelly product/app/NotThere"'], ["TRIM_DROP", "product/app/NotThere"]),
            (['TRIM_ADD="vendor/etc/kw-new.xml product/app/Jelly"'], ["TRIM_ADD", "product/app/Jelly"]),
            (["ANDROID_DISTRO=Android-16"], ["ANDROID_DISTRO", "Android-16"]),
            (["ANDROID_FAMILY=nosuch"], ["ANDROID_FAMILY", "nosuch"]),
            (["ANDROID_WALL_DARK=dusk"], ["ANDROID_WALL_DARK", "'dusk'", "teal-day"]),
            (['ANDROID_WALL_LIGHT="dawn crop"'], ["ANDROID_WALL_LIGHT", "'dawn crop'"]),
            (["ANDROID_WALL_LIGHT="], ["ANDROID_WALL_LIGHT", "''"]),
        ]
        for lines, words in cases:
            with self.subTest(lines=lines):
                d = self.fixture(lines)
                self.assertStops(run(["release.sh", "--print"], KW_ANDROID_VERSIONS=d, ANDROID_RELEASE="t"), *words)

    def test_trim_arithmetic(self):
        """The family's list, in its order, less TRIM_DROP, then TRIM_ADD; nothing else in the print changes."""
        d = self.fixture(['TRIM_DROP="product/app/Jelly system/bin/simpleperf"',
                          'TRIM_ADD="vendor/etc/kw-b.xml vendor/etc/kw-a.xml/"'])
        r = run(["release.sh", "--print"], KW_ANDROID_VERSIONS=d, ANDROID_RELEASE="t")
        self.assertEqual(r.returncode, 0, r.stderr)
        want = []
        for l in self.golden.splitlines():
            if l in ("trim=product/app/Jelly", "trim=system/bin/simpleperf"):
                continue
            want.append("release=t" if l == "release=17" else l)
        last = max(i for i, l in enumerate(want) if l.startswith("trim="))
        want[last + 1:last + 1] = ["trim=vendor/etc/kw-b.xml", "trim=vendor/etc/kw-a.xml"]
        self.assertEqual(r.stdout.splitlines(), want)

    def test_wallpapers_only_from_version_sh(self):
        """A version that sets one prints both after epoch (unset: dawn, crop); 17 sets its dark one, and the
        caller's environment picks none."""
        want = self.golden.replace("wall_light=dawn\n", "wall_light=teal-day\n").replace("release=17\n", "release=t\n")
        r = run(["release.sh", "--print"], KW_ANDROID_VERSIONS=self.fixture(["ANDROID_WALL_LIGHT=teal-day"]),
                ANDROID_RELEASE="t", ANDROID_WALL_LIGHT="ember-day")
        self.assertEqual((r.returncode, r.stderr), (0, ""))
        self.assertEqual(r.stdout, want)
        r = run(["release.sh", "--print"], ANDROID_WALL_LIGHT="teal-day", ANDROID_WALL_DARK="teal-night")
        self.assertEqual((r.returncode, r.stderr), (0, ""))
        self.assertEqual(r.stdout, self.golden)
        r = run(["-c", '. ./release.sh; echo "$ANDROID_WALL_LIGHT $ANDROID_WALL_DARK"'], ANDROID_WALL_DARK="teal-night")
        self.assertEqual((r.returncode, r.stderr, r.stdout), (0, "", "dawn ocean-night\n"))

    def test_bisect_switches(self):
        """KW_ANDROID_TRIM and KW_ANDROID_APEX_KEEP replace the lists (no delta checks); virt.apex's line must stay."""
        d = self.fixture(['TRIM_DROP="product/app/NotThere"'])
        r = run(["release.sh", "--print"], KW_ANDROID_VERSIONS=d, ANDROID_RELEASE="t",
                KW_ANDROID_TRIM=" product/app/Jelly\n\tsystem/fonts/ ", KW_ANDROID_APEX_KEEP="""
            system/apex/com.android.virt.apex   apex_manifest.pb  bin/*
            system/apex/com.android.rkpd.apex apex_manifest.pb""")
        self.assertEqual(r.returncode, 0, r.stderr)
        out = r.stdout.splitlines()
        self.assertEqual([l for l in out if l.startswith("trim=")], ["trim=product/app/Jelly", "trim=system/fonts"])
        self.assertEqual([l for l in out if l.startswith("apex_keep=")],
                         ["apex_keep=system/apex/com.android.virt.apex apex_manifest.pb bin/*",
                          "apex_keep=system/apex/com.android.rkpd.apex apex_manifest.pb"])
        r = run(["release.sh", "--print"], KW_ANDROID_TRIM="")
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertNotIn("trim=", r.stdout)
        self.assertStops(run(["release.sh", "--print"], KW_ANDROID_APEX_KEEP="system/apex/com.android.rkpd.apex x"),
                         "no virt.apex line")

    def test_kw_distro_is_kw_init_define(self):
        with open(os.path.join(ANDROID, "build.sh")) as f:
            build = f.read().splitlines()
        cc = [l for l in build if "kw-init.c" in l and "cc_guest" in l]
        self.assertEqual(len(cc), 1, cc)
        self.assertIn('-DKW_DISTRO="\\"$ANDROID_DISTRO\\""', cc[0])
        writes = [l for l in build if "usr/lib/kw-distro" in l and ">" in l]
        self.assertEqual(writes, ['echo "$ANDROID_DISTRO" > "$S/usr/lib/kw-distro"'])
        with open(os.path.join(ANDROID, "kw-init.c")) as f:
            src = f.read()
        self.assertIn('#define DATA "/data/distros/" KW_DISTRO\n', src)
        self.assertNotIn('"/data/distros/android"', src)

    @unittest.skipUnless(os.environ.get("ZIG") or shutil.which("zig"), "no zig on PATH (wk-build runs this)")
    def test_kw_init_define(self):
        zig = os.environ.get("ZIG") or shutil.which("zig")
        d = tempfile.mkdtemp(prefix="kw-init-")
        self.addCleanup(shutil.rmtree, d, True)
        cc = [zig, "cc", "-target", "aarch64-linux-musl", "-mcpu=generic", "-static", "-O2", "-s", "-Wall", "-Wextra"]
        src = os.path.join(ANDROID, "kw-init.c")
        r = subprocess.run(cc + ["-o", f"{d}/none", src], capture_output=True, text=True)
        self.assertNotEqual(r.returncode, 0)
        self.assertIn("KW_DISTRO", r.stderr)
        r = subprocess.run(cc + ['-DKW_DISTRO="android16"', "-o", f"{d}/kw-init", src], capture_output=True, text=True)
        self.assertEqual(r.returncode, 0, r.stderr)
        with open(f"{d}/kw-init", "rb") as f:
            self.assertIn(b"/data/distros/android16/data\0", f.read())

    def test_redroid_slot(self):
        lineage = run(["-c", ". ./release.sh; declare -F"])
        self.assertEqual(lineage.returncode, 0, lineage.stderr)
        for fn in FAMILY_STEPS:
            self.assertIn(f"declare -f {fn}\n", lineage.stdout)
        for fn in FAMILY_STEPS:
            with self.subTest(fn=fn):
                r = run(["-c", f". ./release.sh; . families/redroid/family.sh; {fn}; echo after"])
                self.assertStops(r, "the redroid family is not built yet")


if __name__ == "__main__":
    unittest.main()
