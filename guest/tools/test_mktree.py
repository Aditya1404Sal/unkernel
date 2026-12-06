# SPDX-License-Identifier: MIT
# Copyright (C) 2026 Aditya Salunkhe
# mktree.py --first: the listed files move to the front of a tar stream; a GNU tar comes out as GNU, byte for byte as
# an independent rewrite of it, and a pax tar keeps its extended headers (the android image's xattrs).
#
#   python3 guest/tools/test_mktree.py
import contextlib
import importlib.util
import io
import os
import tarfile
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location("mktree", os.path.join(HERE, "mktree.py"))
mktree = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mktree)

FILES = {"./a": b"alpha" * 100, "./b": b"bravo" * 100, "./c": b"charlie" * 100}


def write_tar(path, fmt, xattrs=False):
    with tarfile.open(path, "w", format=fmt) as t:
        for name, data in FILES.items():
            m = tarfile.TarInfo(name)
            m.size = len(data)
            m.mtime = 1700000000
            if xattrs:
                m.pax_headers = {"SCHILY.xattr.security.selinux": "u:object_r:system_file:s0"}
            t.addfile(m, io.BytesIO(data))


def rewrite(path, order, fmt):
    """The same members in `order`, written as the stream a reader of `path` would expect."""
    out = path + ".expected"
    with tarfile.open(path) as t, tarfile.open(out, "w", format=fmt) as o:
        by = {m.name: m for m in t.getmembers()}
        for n in order:
            o.addfile(by[n], t.extractfile(by[n]))
    return out


class First(unittest.TestCase):
    def run_first(self, d, fmt, xattrs):
        src, lst, out = (os.path.join(d, n) for n in ("in.tar", "list", "out.tar"))
        write_tar(src, fmt, xattrs)
        with open(lst, "w") as f:
            f.write("c\n")
        with contextlib.redirect_stdout(io.StringIO()):
            mktree.first(lst, src, out)
        return src, out

    def test_gnu_tar_comes_out_byte_for_byte(self):
        with tempfile.TemporaryDirectory() as d:
            src, out = self.run_first(d, tarfile.GNU_FORMAT, False)
            with open(out, "rb") as a, open(rewrite(src, ["./c", "./a", "./b"], tarfile.GNU_FORMAT), "rb") as b:
                self.assertEqual(a.read(), b.read())

    def test_pax_tar_keeps_its_xattrs(self):
        with tempfile.TemporaryDirectory() as d:
            _, out = self.run_first(d, tarfile.PAX_FORMAT, True)
            with tarfile.open(out) as t:
                members = t.getmembers()
                self.assertEqual([m.name for m in members], ["./c", "./a", "./b"])
                for m in members:
                    self.assertEqual(m.pax_headers.get("SCHILY.xattr.security.selinux"), "u:object_r:system_file:s0")
                self.assertEqual(t.extractfile(members[0]).read(), FILES["./c"])


if __name__ == "__main__":
    unittest.main()
