# SPDX-License-Identifier: GPL-2.0-or-later
# Copyright (C) 2026 Aditya Salunkhe
# apk.py: an edit that keeps the APK's own signing block (`keep`), and an edit signed again (v2,v3), on a small APK
# signed in the test by a throwaway key made in a temporary folder.
#
#   python3 -I guest/distro/android/tools/test_apk.py
import contextlib
import hashlib
import importlib.util
import io
import json
import os
import struct
import subprocess
import sys
import tempfile
import unittest
import zipfile

HERE = os.path.dirname(os.path.abspath(__file__))
sys.dont_write_bytecode = True                  # no __pycache__ in the source tree
spec = importlib.util.spec_from_file_location("apk", os.path.join(HERE, "apk.py"))
apk = importlib.util.module_from_spec(spec)
spec.loader.exec_module(apk)

# Deflated at level 0 (stored blocks), so the fixture's bytes do not depend on zlib's version.
ENTRIES = [
    ("AndroidManifest.xml", b"<manifest package='kw.test'/>\n" * 40, zipfile.ZIP_DEFLATED),
    ("classes.dex", bytes(range(256)) * 64, zipfile.ZIP_STORED),
    ("lib/arm64-v8a/libkw.so", b"\x7fELF" + b"a" * 5000, zipfile.ZIP_DEFLATED),
    ("lib/armeabi-v7a/libkw.so", b"\x7fELF" + b"v" * 6000, zipfile.ZIP_DEFLATED),
    ("lib/x86/libkw.so", b"\x7fELF" + b"x" * 7000, zipfile.ZIP_DEFLATED),
    ("lib/x86_64/libkw.so", b"\x7fELF" + b"y" * 8000, zipfile.ZIP_DEFLATED),
    ("res/raw/main_de.dict", b"de" * 3000, zipfile.ZIP_STORED),
    ("res/raw/main_en.dict", b"en" * 3000, zipfile.ZIP_STORED),
    ("META-INF/MANIFEST.MF", b"Manifest-Version: 1.0\r\nCreated-By: kw test\r\n\r\n", zipfile.ZIP_DEFLATED),
    ("META-INF/CERT.SF", b"Signature-Version: 1.0\r\nX-Android-APK-Signed: 2, 3\r\n\r\n", zipfile.ZIP_DEFLATED),
    ("META-INF/CERT.RSA", b"\x30\x82" + b"r" * 600, zipfile.ZIP_DEFLATED),
]
V1 = ["META-INF/CERT.RSA", "META-INF/CERT.SF", "META-INF/MANIFEST.MF"]
FOREIGN = ["lib/x86/", "lib/x86_64/", "lib/armeabi-v7a/"]
# The unsigned v2,v3 edit of the signed fixture (FOREIGN and V1 out): edit()'s bytes, pinned.
V2V3_EDIT = "8c11cec24c32204f55185ad345e41ef80e9dc1d0eaadfa46fdfcc9239930cc38"


def fixture():
    """The fixture APK, unsigned: ENTRIES with a fixed time and mode, no extra fields."""
    b = io.BytesIO()
    with zipfile.ZipFile(b, "w") as z:
        for name, data, method in ENTRIES:
            i = zipfile.ZipInfo(name, (2026, 1, 1, 0, 0, 0))
            i.external_attr = 0o644 << 16
            z.writestr(i, data, compress_type=method, compresslevel=0 if method == zipfile.ZIP_DEFLATED else None)
    return b.getvalue()


def sha(b):
    return hashlib.sha256(b).hexdigest()


def read(path):
    with open(path, "rb") as f:
        return f.read()


class Apk(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        # The key and certificate live only in this folder, which goes at the end.
        cls.tmp = tempfile.TemporaryDirectory()
        cls.pass_env = os.environ.pop("KW_ANDROID_KEY_PASS", None)
        t = cls.tmp.name
        for args in (["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", f"{t}/key.pem",
                      "-out", f"{t}/cert.pem", "-days", "2", "-subj", "/CN=apk.py test, throwaway"],
                     ["pkcs12", "-export", "-inkey", f"{t}/key.pem", "-in", f"{t}/cert.pem", "-name", "test",
                      "-passout", "pass:", "-out", f"{t}/key.p12"]):
            subprocess.run(["openssl", *args], check=True, capture_output=True)
        cls.key = f"{t}/key.p12"
        cls.signer = apk.Signer(cls.key)
        cls.signed = apk.sign(fixture(), [apk.V2, apk.V3], cls.signer)

    @classmethod
    def tearDownClass(cls):
        cls.tmp.cleanup()
        if cls.pass_env is not None:
            os.environ["KW_ANDROID_KEY_PASS"] = cls.pass_env

    def assert_entries(self, data, gone):
        """data reads as a zip of ENTRIES but `gone`, each entry's bytes as they were."""
        with zipfile.ZipFile(io.BytesIO(data)) as z:
            self.assertIsNone(z.testzip())
            self.assertEqual(z.namelist(), [n for n, _, _ in ENTRIES if n not in gone])
            for n, d, _ in ENTRIES:
                if n not in gone:
                    self.assertEqual(z.read(n), d, n)

    def test_keep_keeps_the_signing_blocks_bytes_and_the_certificate(self):
        d = self.signed
        names0, cert0, stale0 = apk.verify(d)
        self.assertEqual((names0, stale0), (["v2", "v3"], []))
        e, (dropped, changed) = apk.edit(d, FOREIGN, keep=True)
        self.assertEqual((dropped, changed), (3, 0))
        k = apk.keep_block(d, e)
        end0, cd0, _, _ = apk.sections(d)
        end1, cd1, _, _ = apk.sections(k)
        self.assertEqual(k[end1:cd1], d[end0:cd0], "the signing block's bytes")
        ecd = apk.sections(e)[1]
        self.assertEqual((k[:ecd], end1), (e[:ecd], ecd), "the edit's entries, then the block")
        self.assertEqual(k[cd1:-22], e[ecd:-22], "then the edit's central directory")
        self.assertEqual(struct.unpack_from("<I", k, len(k) - 6)[0], cd1, "which the end record points at")
        names1, cert1, stale1 = apk.verify(k, stale_ok=True)
        self.assertEqual((names1, cert1), (names0, cert0), "the same schemes and certificate")
        self.assertEqual(stale1, ["v2", "v3"], "both content digests reported stale")
        with self.assertRaises(SystemExit):
            apk.verify(k)
        self.assert_entries(k, [n for n, _, _ in ENTRIES if n.startswith(tuple(FOREIGN))])

    def test_keep_refuses_a_token_that_takes_out_the_v1_files(self):
        for token in ("META-INF/", "META-INF/CERT.SF", "META-INF/MANIFEST.MF", "META-INF/CERT"):
            with self.assertRaises(SystemExit, msg=token) as c:
                apk.edit(self.signed, ["lib/x86/", token], keep=True)
            self.assertIn("v1", str(c.exception.code), token)

    def test_a_v2_v3_edit_is_unchanged(self):
        with self.assertRaises(SystemExit) as c:
            apk.edit(self.signed, FOREIGN)
        self.assertIn("v1 signature file", str(c.exception.code), "an edit to be signed again names the v1 files")
        e, (dropped, changed) = apk.edit(self.signed, FOREIGN + V1)
        self.assertEqual((dropped, changed), (6, 0))
        self.assertEqual(sha(e), V2V3_EDIT)
        end, cd_off, cd, _ = apk.sections(e)
        self.assertEqual(end, cd_off, "the edit has no signing block")
        s = apk.sign(e, [apk.V2, apk.V3], self.signer)
        end1, cd1, cd1b, _ = apk.sections(s)
        self.assertEqual(s[:cd_off], e[:cd_off])
        self.assertEqual(s[cd_off:end1], bytes(end1 - cd_off), "zero padding up to the block")
        self.assertEqual((end1 % apk.PAGE, cd1b), (0, cd))
        names, cert, stale = apk.verify(s)
        self.assertEqual((names, cert, stale), (["v2", "v3"], apk.sha(self.signer.cert), []))
        self.assert_entries(s, [n for n, _, _ in ENTRIES if n.startswith(tuple(FOREIGN)) or n in V1])

    def test_apply_keeps_a_keep_lines_block_and_signs_a_v2_v3_line_again(self):
        with tempfile.TemporaryDirectory() as t:
            stage = os.path.join(t, "stage")
            for rel in ("product/priv-app/kw/kw.apk", "product/app/kw2/kw2.apk"):
                os.makedirs(os.path.dirname(os.path.join(stage, rel)))
                with open(os.path.join(stage, rel), "wb") as f:
                    f.write(self.signed)
            kept_edit = sha(apk.edit(self.signed, FOREIGN, keep=True)[0])
            with open(f"{t}/spec", "w") as f:
                f.write("# a comment\n"
                        f"product/priv-app/kw/kw.apk {sha(self.signed)} {kept_edit} keep {' '.join(FOREIGN)}\n"
                        f"product/app/kw2/kw2.apk {sha(self.signed)} {V2V3_EDIT} v2,v3 {' '.join(FOREIGN + V1)}\n")
            with open(f"{t}/trim.json", "w") as f:
                json.dump({"packages": {}, "removed": []}, f)
            with open(os.devnull, "w") as quiet, contextlib.redirect_stdout(quiet):
                apk.apply(stage, f"{t}/spec", self.key, f"{t}/trim.json", f"{t}/out.json")
            out = json.loads(read(f"{t}/out.json"))
            kept = read(os.path.join(stage, "product/priv-app/kw/kw.apk"))
            signed = read(os.path.join(stage, "product/app/kw2/kw2.apk"))
            self.assertEqual(kept, apk.keep_block(self.signed, apk.edit(self.signed, FOREIGN, keep=True)[0]))
            self.assertEqual(apk.verify(signed), (["v2", "v3"], apk.sha(self.signer.cert), []))
            a, b = out["apks"]
            self.assertEqual((a["path"], a["kept"], a["staleDigests"], a["signed"]),
                             ("/product/priv-app/kw/kw.apk", True, ["v2", "v3"], sha(kept)))
            self.assertEqual((b["path"], b.get("kept", False), b["schemes"], b["signed"]),
                             ("/product/app/kw2/kw2.apk", False, ["v2", "v3"], sha(signed)))


if __name__ == "__main__":
    unittest.main()
