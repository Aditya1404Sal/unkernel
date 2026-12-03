#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-2.0-or-later
# Copyright (C) 2026 Aditya Salunkhe
"""The image id of the android image's stage (guest/distro/android/build.sh),
in the manner of guest/tools/mktree.py's: PREFIX-<16 hex digits>, a SHA-256
of every entry but usr/lib/kw-image (the id file itself), in path order
(parents first, names as bytes): its path, type and mode bits, owner, xattrs
(the SELinux labels), link target, contents, and for a hard link the first
path of its inode; not times. So an identical rebuild keeps the id, and any
change to what the image holds, its signatures included, gives a new one.

    tree-id.py STAGE PREFIX
"""
import hashlib
import os
import stat
import sys

ID_FILE = "usr/lib/kw-image"


def main():
    if len(sys.argv) != 3:
        sys.exit("usage: tree-id.py STAGE PREFIX")
    stage, prefix = sys.argv[1], sys.argv[2]
    h = hashlib.sha256()
    first = {}

    def entry(rel):
        p = os.path.join(stage, rel) if rel else stage
        st = os.lstat(p)
        names = sorted(os.listxattr(p, follow_symlinks=False))
        h.update(f"{rel}\0{st.st_mode:o}\0{st.st_uid}:{st.st_gid}\0".encode())
        for n in names:
            v = os.getxattr(p, n, follow_symlinks=False)
            h.update(f"x {n} {len(v)}\0".encode() + v)
        if stat.S_ISLNK(st.st_mode):
            h.update(b"l " + os.fsencode(os.readlink(p)) + b"\0")
        elif stat.S_ISREG(st.st_mode):
            if st.st_nlink > 1 and (st.st_dev, st.st_ino) in first:
                h.update(b"h " + os.fsencode(first[st.st_dev, st.st_ino]) + b"\0")
                return
            first[st.st_dev, st.st_ino] = rel
            f = hashlib.sha256()
            with open(p, "rb") as r:
                while b := r.read(1 << 20):
                    f.update(b)
            h.update(f"f {st.st_size} {f.hexdigest()}\0".encode())
        elif stat.S_ISCHR(st.st_mode) or stat.S_ISBLK(st.st_mode):
            h.update(f"d {os.major(st.st_rdev)}:{os.minor(st.st_rdev)}\0".encode())
        if stat.S_ISDIR(st.st_mode):
            for n in sorted(os.listdir(p), key=os.fsencode):
                r = f"{rel}/{n}" if rel else n
                if r != ID_FILE:
                    entry(r)

    entry("")
    print(f"{prefix}-{h.hexdigest()[:16]}")


main()
