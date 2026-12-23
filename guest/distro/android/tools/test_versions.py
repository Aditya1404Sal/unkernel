# SPDX-License-Identifier: GPL-2.0-or-later
# Copyright (C) 2026 Aditya Salunkhe
# The android 15 and 16 parts (versions/15, versions/16): release.sh's print for each (their wallpapers too), their
# APEX lines, rc snippets and rootfs headers; and, when the images folder is there (each version's partition
# manifests, APKs and vendor .rc files), their trim paths, apk-edits lines and restore and warm lists against the
# version's own files.
#
#   cd guest/distro/android/tools && python3 -I test_versions.py
import contextlib
import hashlib
import importlib.util
import io
import os
import re
import subprocess
import sys
import unittest
import zipfile

HERE = os.path.dirname(os.path.abspath(__file__))
ANDROID = os.path.dirname(HERE)
VERSIONS = os.path.join(ANDROID, "versions")
STAGE_SH = os.path.normpath(os.path.join(ANDROID, "..", "..", "lib", "stage.sh"))
IMAGES = os.path.expanduser("~/Desktop/android-unkernel/images")
PARTS = ("system", "system_ext", "product", "vendor", "odm", "vendor_dlkm", "system_dlkm")
sys.dont_write_bytecode = True
spec = importlib.util.spec_from_file_location("apk", os.path.join(HERE, "apk.py"))
apk = importlib.util.module_from_spec(spec)
spec.loader.exec_module(apk)

URL = "https://github.com/jqssun/android-lineage-qemu/releases/download"
WANT = {
    "16": {
        "distro": "android16", "sdk": "36", "version": "23.2-20261019", "epoch": "1792368000",
        "zip": "UTM-VM-lineage-23.2-20261019-jqssun-virtio_arm64only.zip 1121501784 "
               "171c0d215899d68f070fd45aea05ddb25737cf4ff16a25468e7cafbc65f4d8c9 "
               f"{URL}/v2026.10.18/UTM-VM-lineage-23.2-20261019-jqssun-virtio_arm64only.zip",
        "member": "LineageOS_on_arm64.utm/Data/vda.qcow2 qcow2 2255945728 "
                  "c029184fe55eeb83556067ce64f3a6ec3efee71f4ffeff491f27944a1b22c7a6",
        "wall_light": "teal-day", "wall_dark": "teal-night",
    },
    "15": {
        "distro": "android15", "sdk": "35", "version": "22.2-20251011", "epoch": "1760140800",
        "zip": "UTM-VM-lineage-22.2-20251011-jqssun-virtio_arm64only.zip 959333126 "
               "2c25663c63f634f1cc2033ce41b14de87976652c59a1c2a786df9b3dac459f78 "
               f"{URL}/v2025.10.11/UTM-VM-lineage-22.2-20251011-jqssun-virtio_arm64only.zip",
        "member": "LineageOS_on_arm64.utm/Data/vda.img raw 5368709120 "
                  "662d7879436d9d32f9284f73bfdad670d003357a193f4f29f577944ef01a1a7e",
        "wall_light": "ember-day", "wall_dark": "ember-night",
    },
}
PATCHES = ["init", "netbpfload", "libmeminfo", "libandroid_servers"]
VULKAN = ["vendor/etc/permissions/android.hardware.vulkan.compute-0.prebuilt.xml",
          "vendor/etc/permissions/android.hardware.vulkan.level-1.prebuilt.xml",
          "vendor/etc/permissions/android.hardware.vulkan.version-1_3.prebuilt.xml",
          "vendor/etc/permissions/android.software.vulkan.deqp.level-latest.prebuilt.xml"]
DROPS = {"16": 15, "15": 22}
# The patterns of 17's APEX lines each version's payloads lack.
FLAGS = ["etc/aconfig_flags.pb", "etc/flag.*", "etc/package.map"]
LACKS = {
    "16": {"com.android.virt.apex": ["etc/sysconfig/*.xml"],
           "com.android.adservices.apex": ["etc/sysconfig/preinstalled-packages-com.android.sdksandbox.xml"],
           "com.android.nfcservices.apex": ["etc/boot-image.prof"]},
    "15": {"com.android.virt.apex": FLAGS + ["etc/sysconfig/*.xml"],
           "com.android.adservices.apex": ["etc/sysconfig/preinstalled-packages-com.android.sdksandbox.xml"],
           "com.android.rkpd.apex": FLAGS,
           "com.android.nfcservices.apex": FLAGS + ["etc/boot-image.prof"]},
}
# 15's launcher overlay is Trebuchet's; the images folder names its copy Trebuchet_rro.apk.
RRO = "__lineage_virtio_arm64only__auto_generated_rro_product.apk"
RENAMED = {"15": {f"product/overlay/Launcher3QuickStep{RRO}": f"product/overlay/TrebuchetQuickStep{RRO}"}}
IN_IMAGES = {"15": {f"TrebuchetQuickStep{RRO}": "Trebuchet_rro.apk"}}
THEMING = "arsc:set-item:array/theming_defaults="
ENGLISH = re.compile(r"res/raw/main_en(_[a-z]+)?\.dict")


def env(**kw):
    """The caller's environment without the build's own variables, then kw."""
    e = {k: v for k, v in os.environ.items() if not k.startswith(("ANDROID_", "KW_ANDROID_"))}
    e.update(kw)
    return e


def bash(args, rel):
    return subprocess.run(["/bin/bash"] + args, cwd=ANDROID, env=env(ANDROID_RELEASE=rel), capture_output=True,
                          text=True)


def printed(test, rel):
    """release.sh --print for rel, as (key, value) pairs."""
    r = bash(["release.sh", "--print"], rel)
    test.assertEqual((r.returncode, r.stderr), (0, ""))
    return [tuple(l.split("=", 1)) for l in r.stdout.splitlines()]


def sourced(test, rel, cmd):
    """cmd's output lines after `. ./release.sh` for rel."""
    r = bash(["-c", f". ./release.sh; {cmd}"], rel)
    test.assertEqual((r.returncode, r.stderr), (0, ""))
    return r.stdout.split()


def values(pairs, key):
    return [v for k, v in pairs if k == key]


def lines(path):
    with open(path) as f:
        return f.read().splitlines()


def spec_lines(path):
    return [l.split() for l in lines(path) if l.split() and not l.startswith("#")]


def sha(b):
    return hashlib.sha256(b).hexdigest()


class Paths:
    """The stage paths of a version's partitions (the images folder's manifests); an .apex path is there as .apex or
    .capex (the build expands each capex)."""

    def __init__(self, rel):
        self.paths, self.sizes = set(), {}
        for p in PARTS:
            for l in lines(os.path.join(IMAGES, "manifests", f"{rel}-{p}.tsv")):
                f = l.split("\t")
                path = f[6].split(" -> ")[0].rstrip("/").lstrip("/")
                self.paths.add(path)
                self.sizes[path] = int(f[4])

    def __contains__(self, p):
        return p in self.paths or p.endswith(".apex") and p[:-5] + ".capex" in self.paths


def has_images(*rels):
    return all(os.path.isfile(os.path.join(IMAGES, "manifests", f"{r}-{p}.tsv")) for r in rels for p in PARTS)


class Versions(unittest.TestCase):
    def test_release_print_for_16_and_15(self):
        for rel, w in WANT.items():
            with self.subTest(rel=rel):
                out = printed(self, rel)
                for key, want in [("release", rel), ("family", "lineage"), ("distro", w["distro"]),
                                  ("sdk", w["sdk"]), ("version", w["version"]), ("zip", w["zip"]),
                                  ("member", w["member"]), ("epoch", w["epoch"]),
                                  ("wall_light", w["wall_light"]), ("wall_dark", w["wall_dark"])]:
                    self.assertEqual(values(out, key), [want], key)
                self.assertEqual(values(out, "patch"), PATCHES)
                add = sourced(self, rel, "echo $TRIM_ADD")
                self.assertEqual(add[:len(VULKAN)], VULKAN)
                self.assertEqual(values(out, "trim")[-len(add):], add)
                files = values(out, "file")
                self.assertIn(f"system/etc/init/zz-kw-android-{rel}.rc", files)
                self.assertIn("system/etc/init/zz-kw-android.rc", files)
                self.assertNotIn("system/etc/init/zz-kw-android-%s.rc" % ("15" if rel == "16" else "16"), files)
                self.assertIn("usr/lib/kw-android/look.sh", files)
                # the version's tree is installed last: 15's look.sh replaces the common one
                trees = [os.path.realpath(t) for t in sourced(self, rel, 'printf "%s\\n" "${rootfs_trees[@]}"')]
                self.assertEqual(trees, [os.path.realpath(os.path.join(ANDROID, t)) for t in
                                         ("rootfs", "families/lineage/rootfs", f"versions/{rel}/rootfs")])
                own = os.path.join(VERSIONS, rel, "rootfs", "usr", "lib", "kw-android", "look.sh")
                self.assertEqual(os.path.isfile(own), rel == "15")
                for name in ("restore-files", "warm-files", "apk-edits"):
                    with open(os.path.join(VERSIONS, rel, name), "rb") as f:
                        self.assertIn(f"{name} {sha(f.read())}", values(out, "list"))

    def test_17_dark_wallpaper_is_ocean_night(self):
        """17 sets only its dark key: release.sh prints the pair with the light one at its default, dawn."""
        out = printed(self, "17")
        self.assertEqual(values(out, "wall_dark"), ["ocean-night"])
        self.assertEqual(values(out, "wall_light"), ["dawn"])

    def test_15s_trim_adds_its_moved_apps_and_wifi_daemons(self):
        add = sourced(self, "15", "echo $TRIM_ADD")
        self.assertEqual(add, VULKAN + [
            "product/app/LocalContactsBackup", "system/priv-app/AvatarPicker",
            "vendor/bin/hw/wpa_supplicant", "vendor/etc/init/android.hardware.wifi.supplicant-service.rc",
            "vendor/etc/vintf/manifest/android.hardware.wifi.supplicant.xml",
            "vendor/bin/hw/hostapd", "vendor/etc/init/hostapd.android.rc",
            "vendor/etc/vintf/manifest/android.hardware.wifi.hostapd.xml"])
        self.assertEqual(sourced(self, "16", "echo $TRIM_ADD"), VULKAN)

    def test_apex_keep_is_17s_less_what_the_payloads_lack(self):
        keep17 = values(printed(self, "17"), "apex_keep")
        for rel, lacks in LACKS.items():
            with self.subTest(rel=rel):
                want = []
                for l in keep17:
                    a, *pats = l.split()
                    gone = lacks.get(os.path.basename(a), [])
                    for g in gone:
                        self.assertIn(g, pats, f"{a} {g}")
                    want.append(" ".join([a] + [p for p in pats if p not in gone]))
                self.assertEqual(values(printed(self, rel), "apex_keep"), want)

    def test_the_rc_snippets_set_ro_opengles_version_196608_at_early_init_and_no_service(self):
        for rel in WANT:
            with self.subTest(rel=rel):
                rc = os.path.join(VERSIONS, rel, "rootfs", "system", "etc", "init", f"zz-kw-android-{rel}.rc")
                s = rc_sections(rc)
                early = ["setprop ro.opengles.version 196608"]
                if rel == "16":
                    early.append("exec_start system_aconfigd_platform_init")
                else:
                    early.append("setprop persist.sys.fuse.passthrough.enable false")
                self.assertEqual(s[0], ("on early-init", early))
                # init refuses a system .rc's override of a vendor service (15's vendor.dlkm_loader runs as it is)
                self.assertEqual([x for x in s if x[0].startswith("service ")], [])
                if rel == "15":
                    # 15's init.rc sets sys.use_memfd false at post-fs-data
                    self.assertEqual(s[1:], [("on post-fs-data", ["setprop sys.use_memfd true"])])
                else:
                    self.assertEqual(len(s), 1)

    def test_only_17_has_the_lite_switch(self):
        trees = [os.path.join(VERSIONS, "15"), os.path.join(VERSIONS, "16"),
                 os.path.join(ANDROID, "families"), os.path.join(ANDROID, "rootfs")]
        for t in trees:
            for d, _, ns in os.walk(t):
                for n in ns:
                    with self.subTest(path=os.path.join(d, n)):
                        with open(os.path.join(d, n), "rb") as f:
                            self.assertNotIn(b"kw_lite", f.read())

    def test_every_lite_line_sits_under_the_switch(self):
        rc = os.path.join(VERSIONS, "17", "rootfs", "system", "etc", "init", "zz-kw-android-17.rc")
        self.assertEqual(rc_sections(rc), [
            ("on early-init && property:ro.boot.kw_lite=1", [
                "setprop ro.config.low_ram true",
                "setprop ro.lmk.critical_upgrade true",
                "setprop ro.lmk.upgrade_pressure 40",
                "setprop ro.lmk.downgrade_pressure 60",
                "setprop ro.lmk.kill_heaviest_task false"]),
            ("on property:sys.boot_completed=1 && property:ro.boot.kw_lite=1", [
                "exec -- /system/bin/device_config put activity_manager_native_boot use_compaction false"])])

    def test_the_versions_rootfs_files_have_a_header_install_tree_strips(self):
        # all with comment syntax: no .license files
        own = {"16": ["system/etc/init/zz-kw-android-16.rc"],
               "15": ["system/etc/init/zz-kw-android-15.rc", "usr/lib/kw-android/look.sh"],
               "17": ["system/etc/init/zz-kw-android-17.rc"]}
        for rel in own:
            root = os.path.join(VERSIONS, rel, "rootfs")
            found = sorted(os.path.relpath(os.path.join(d, n), root) for d, _, ns in os.walk(root) for n in ns)
            self.assertEqual(found, own[rel])
            for f in found:
                p = os.path.join(root, f)
                with self.subTest(path=os.path.relpath(p, VERSIONS)):
                    r = subprocess.run(["/bin/bash", "-c", '. "$1"; strip_header "$2"', "_", STAGE_SH, p],
                                       capture_output=True, text=True)
                    self.assertEqual((r.returncode, r.stderr), (0, ""))
                    self.assertNotIn("SPDX-License-Identifier", r.stdout)
                    self.assertTrue(r.stdout.strip())

    @unittest.skipUnless(has_images("15", "16", "17"), "no images folder (manifests/)")
    def test_every_trim_path_of_15_and_16_is_in_its_partitions(self):
        for rel in ("17", "16", "15"):              # 17: the check's reference
            with self.subTest(rel=rel):
                there = Paths(rel)
                self.assertEqual([t for t in values(printed(self, rel), "trim") if t not in there], [])

    @unittest.skipUnless(has_images("15", "16"), "no images folder (manifests/)")
    def test_every_trim_drop_path_is_absent_from_its_partitions(self):
        for rel, n in DROPS.items():
            with self.subTest(rel=rel):
                drop = sourced(self, rel, "echo $TRIM_DROP")
                self.assertEqual(len(drop), n)
                there = Paths(rel)
                self.assertEqual([p for p in drop if p in there], [])

    @unittest.skipUnless(has_images("15", "16") and all(os.path.isdir(os.path.join(IMAGES, f"x{r}", "apk"))
                                                        for r in ("15", "16")), "no images folder (xN/apk/)")
    def test_each_apk_edits_original_is_the_images_file_and_apk_py_edit_gives_edited(self):
        spec17 = spec_lines(os.path.join(VERSIONS, "17", "apk-edits"))
        for rel in WANT:
            there = Paths(rel)
            spec = spec_lines(os.path.join(VERSIONS, rel, "apk-edits"))
            self.assertEqual([f[0] for f in spec], [RENAMED.get(rel, {}).get(f[0], f[0]) for f in spec17])
            for f, f17 in zip(spec, spec17):
                with self.subTest(rel=rel, path=f[0]):
                    name = os.path.basename(f[0])
                    src = os.path.join(IMAGES, f"x{rel}", "apk", IN_IMAGES.get(rel, {}).get(name, name))
                    if not os.path.exists(src):
                        # the pins' apps (Fennec, microG): the same file in every version
                        self.assertIn(name, ("org.mozilla.fennec_fdroid.apk", "com.google.android.gms.apk"))
                        self.assertEqual(f, f17)
                        continue
                    with open(src, "rb") as h:
                        d = h.read()
                    self.assertEqual(sha(d), f[1])
                    self.assertEqual(len(d), there.sizes[f[0]])
                    self.assertEqual(f[3], f17[3])
                    names = zipfile.ZipFile(io.BytesIO(d)).namelist()
                    # 17's tokens (but theming_defaults, which no 15 or 16 overlay has), then the APK's v1
                    # signature files: the new signature is the only one
                    want = [t for t in f17[4:] if not t.startswith(THEMING)] + [n for n in names if apk.is_v1(n)]
                    self.assertEqual(f[4:], want)
                    if name == "LatinIME.apk":
                        dicts = {n for n in names if re.fullmatch(r"res/raw/main_.*\.dict", n) and
                                 not ENGLISH.fullmatch(n)}
                        self.assertEqual({t for t in f[4:] if t.startswith("res/raw/")}, dicts)
                    with contextlib.redirect_stdout(io.StringIO()):
                        e, _ = apk.edit(d, [t for t in f[4:] if not t.startswith("when:")], f[3] == "keep")
                        if name.startswith("framework-res__"):
                            themed = [t for t in f17[4:] if t.startswith(THEMING)]
                            self.assertEqual(len(themed), 1)
                            with self.assertRaises(SystemExit) as no:
                                apk.edit(d, f[4:] + themed)
                            self.assertIn("matched nothing", str(no.exception.code))
                    self.assertEqual(sha(e), f[2])

    @unittest.skipUnless(has_images("15", "16", "17"), "no images folder (manifests/)")
    def test_restore_files_and_warm_files_name_only_the_versions_paths(self):
        in17 = Paths("17")
        for rel in WANT:
            there = Paths(rel)
            for name in ("restore-files", "warm-files"):
                with self.subTest(rel=rel, name=name):
                    want = [p for p in lines(os.path.join(VERSIONS, "17", name)) if p in there or p not in in17]
                    got = lines(os.path.join(VERSIONS, rel, name))
                    self.assertEqual(got, want)
                    self.assertLess(len(got), len(lines(os.path.join(VERSIONS, "17", name))))

    @unittest.skipUnless(os.path.isdir(os.path.join(IMAGES, "x15", "tree")) and
                         os.path.isdir(os.path.join(IMAGES, "x16", "tree")), "no images folder (xN/tree/)")
    def test_16s_vendor_module_loader_is_replaced_15s_is_left(self):
        # 15's: in init.virt.rc, a vendor file, which a system .rc cannot override; it finds no modules and exits 0
        virt = lines(os.path.join(IMAGES, "x15", "tree", "vendor", "etc", "etc", "init", "hw", "init.virt.rc"))
        self.assertIn("service vendor.dlkm_loader /vendor/bin/dlkm_loader", virt)
        own = rc_sections(os.path.join(VERSIONS, "15", "rootfs", "system", "etc", "init", "zz-kw-android-15.rc"))
        self.assertFalse([h for h, body in own if "dlkm_loader" in " ".join([h] + body)])
        # 16's: in /vendor/etc/init, parsed after the family's .rc, which defines it
        mainline = lines(os.path.join(IMAGES, "x16", "tree", "vendor", "etc", "etc", "init",
                                      "dlkm_loader_mainline.rc"))
        self.assertIn("service vendor.dlkm_loader_mainline /vendor/bin/dlkm_loader_mainline", mainline)
        family = rc_sections(os.path.join(ANDROID, "families", "lineage", "rootfs", "system", "etc", "init",
                                          "zz-kw-android.rc"))
        self.assertIn("service vendor.dlkm_loader_mainline /system/bin/true", [h for h, _ in family])


def rc_sections(path):
    """An init .rc file's sections: (the `on` or `service` line, its indented lines), comments and blank lines out."""
    out = []
    for l in lines(path):
        if not l.strip() or l.lstrip().startswith("#"):
            continue
        if l[0] in " \t":
            out[-1][1].append(l.strip())
        else:
            out.append((l.strip(), []))
    return out


if __name__ == "__main__":
    unittest.main()
