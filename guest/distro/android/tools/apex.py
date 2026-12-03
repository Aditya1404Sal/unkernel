#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-2.0-or-later
# Copyright (C) 2026 Aditya Salunkhe
"""The APEXes of the android image (guest/distro/android/build.sh).

    apex.py fs APEX OUT        the file system of APEX's apex_payload.img (a
                               stored entry): its first original_image_size
                               bytes (the AVB footer's)
    apex.py put APEX NEWFS     NEWFS, zero-padded to original_image_size,
                               written over that file system in place; what
                               follows it (AVB hashtree, vbmeta, footer) and
                               the rest of the zip stay, the entry's CRC-32 is
                               set again in both its headers. apexd mounts a
                               payload on a loop device without dm-verity here
                               (the kernel has no device-mapper), so the
                               hashtree is never checked
    apex.py cut TAR OUT CUT XML GLOB...
                               OUT: the members of TAR (GNU tar's pax archive
                               of a payload) whose paths a GLOB names
                               (fnmatch), its symbolic links (no bytes) and
                               the folders that still hold one, each member's
                               header blocks as they are (its mode, owner and
                               xattrs: ACLs whose mask is not the mode's group
                               bits, which a copy onto a file system would
                               change); each file left out written to
                               CUT/PATH, each kept etc/{permissions,sysconfig,
                               default-permissions} XML file to XML/PATH (for
                               trim.py)
    apex.py edit TAR XML       each member of TAR whose file under XML trim.py
                               changed: its data and size (and header
                               checksum) set to the file's
    apex.py expand DIR         each compressed APEX DIR/NAME.capex replaced by
                               its original_apex, DIR/NAME.apex, with the
                               .capex's mode, owner and SELinux label (apexd
                               then mounts it from the image instead of
                               decompressing it into /data at the first boot);
                               prints each NAME.capex it expanded
"""
import fnmatch
import os
import struct
import sys
import zipfile
import zlib


def die(msg):
    sys.exit(f"apex.py: {msg}")


def entry(apex):
    z = zipfile.ZipFile(apex)
    i = z.getinfo("apex_payload.img")
    if i.compress_type != zipfile.ZIP_STORED:
        die(f"{apex}: apex_payload.img is compressed")
    with open(apex, "rb") as f:
        f.seek(i.header_offset)
        h = f.read(30)
    if h[:4] != b"PK\x03\x04":
        die(f"{apex}: no local header for apex_payload.img")
    n, m = struct.unpack_from("<HH", h, 26)
    return i, i.header_offset + 30 + n + m


def fs_size(apex, off, size):
    with open(apex, "rb") as f:
        f.seek(off + size - 64)
        t = f.read(64)
    if t[:4] != b"AVBf":
        die(f"{apex}: no AVB footer")
    return struct.unpack_from(">Q", t, 12)[0]


def tar_members(d):
    """Each member of a GNU tar pax archive: its path (no ./, no trailing /),
    type, first block (its own pax header's), header block, size and end."""
    out, i = [], 0
    while i + 512 <= len(d) and d[i:i + 512] != bytes(512):
        start, pax = i, {}
        if d[i + 156:i + 157] == b"x":
            size = int(d[i + 124:i + 136].split(b"\0")[0].strip() or b"0", 8)
            data, p = d[i + 512:i + 512 + size], 0
            while p < len(data):
                sp = data.index(b" ", p)
                k, _, v = data[sp + 1:p + int(data[p:sp]) - 1].partition(b"=")
                pax[k] = v
                p += int(data[p:sp])
            i += 512 + -(-size // 512) * 512
        h = d[i:i + 512]
        typ = h[156:157]
        if typ not in (b"0", b"\0", b"2", b"5") or b"size" in pax:
            die(f"tar: a member of type {typ!r} (or a pax size) at {i}")
        name, prefix = h[0:100].split(b"\0")[0], h[345:500].split(b"\0")[0]
        path = (pax.get(b"path") or (prefix + b"/" + name if prefix else name)).decode()
        path = (path[2:] if path.startswith("./") else "" if path == "." else path).rstrip("/")
        size = int(h[124:136].split(b"\0")[0].strip() or b"0", 8)
        end = i + 512 + -(-size // 512) * 512
        out.append({"path": path, "type": typ, "start": start, "head": i, "size": size, "end": end})
        i = end
    return out


def tar_bytes(parts):
    out = b"".join(parts) + bytes(1024)
    return out + bytes(-len(out) % 10240)      # GNU tar's 20-block records


def write(root, path, data):
    os.makedirs(os.path.dirname(os.path.join(root, path)), exist_ok=True)
    with open(os.path.join(root, path), "wb") as f:
        f.write(data)


XML = ("etc/permissions/", "etc/sysconfig/", "etc/default-permissions/")


def cut(tar, out, cut_dir, xml_dir, globs):
    d = open(tar, "rb").read()
    ms = tar_members(d)
    files = [m for m in ms if m["type"] in (b"0", b"\0")]
    keep = [m for m in files if any(fnmatch.fnmatchcase(m["path"], g) for g in globs)]
    for g in globs:
        if not any(fnmatch.fnmatchcase(m["path"], g) for m in keep):
            die(f"cut: {g} names nothing")
    held = {m["path"] for m in keep} | {m["path"] for m in ms if m["type"] == b"2"}
    kept = [m for m in ms if m["path"] in held or m["type"] == b"5" and
            (m["path"] == "" or any(h.startswith(m["path"] + "/") for h in held))]
    gone = 0
    for m in files:
        data = d[m["head"] + 512:m["head"] + 512 + m["size"]]
        if m in keep:
            if m["path"].startswith(XML) and m["path"].endswith(".xml"):
                write(xml_dir, m["path"], data)
        else:
            write(cut_dir, m["path"], data)
            gone += m["size"]
            print(f"cut {m['path']:<64} {m['size']:9d} B")
    for m in ms:
        if m["type"] == b"5" and m not in kept:
            print(f"cut {m['path']}/")
    open(out, "wb").write(tar_bytes(d[m["start"]:m["end"]] for m in kept))
    print(f"cut: {gone} B in {len(files) - len(keep)} files out; {sum(m['size'] for m in keep)} B in {len(keep)} files, "
          f"{len(held) - len(keep)} links kept")


def edit(tar, xml_dir):
    d = open(tar, "rb").read()
    parts, n = [], 0
    for m in tar_members(d):
        f = os.path.join(xml_dir, m["path"])
        if m["type"] not in (b"0", b"\0") or not m["path"].startswith(XML) or not m["path"].endswith(".xml"):
            parts.append(d[m["start"]:m["end"]])
            continue
        if not os.path.isfile(f):
            die(f"edit: {m['path']} is gone from {xml_dir} (an emptied payload file is not handled)")
        new = open(f, "rb").read()
        if new == d[m["head"] + 512:m["head"] + 512 + m["size"]]:
            parts.append(d[m["start"]:m["end"]])
            continue
        h = bytearray(d[m["head"]:m["head"] + 512])
        h[124:136] = b"%011o\0" % len(new)
        h[148:156] = b" " * 8
        h[148:156] = b"%06o\0 " % sum(h)
        parts.append(d[m["start"]:m["head"]] + bytes(h) + new + bytes(-len(new) % 512))
        print(f"edited {m['path']}: {m['size']} B -> {len(new)} B")
        n += 1
    open(tar, "wb").write(tar_bytes(parts))
    print(f"edit: {n} member(s) changed")


def put(apex, new_fs):
    i, off = entry(apex)
    size = fs_size(apex, off, i.file_size)
    new = open(new_fs, "rb").read()
    if len(new) > size:
        die(f"{apex}: the new file system ({len(new)} B) is larger than the payload's ({size} B)")
    new += bytes(size - len(new))
    with open(apex, "r+b") as f:
        f.seek(off)
        f.write(new)
        f.seek(off)
        crc = zlib.crc32(f.read(i.file_size)) & 0xFFFFFFFF
        f.seek(i.header_offset + 14)
        f.write(struct.pack("<I", crc))
        f.seek(0)
        d = f.read()
        cd = struct.unpack_from("<I", d, d.rfind(b"PK\x05\x06") + 16)[0]
        p = cd
        while d[p:p + 4] == b"PK\x01\x02":       # the central directory record: its CRC at +16
            n, m, k = struct.unpack_from("<HHH", d, p + 28)
            if d[p + 46:p + 46 + n] == b"apex_payload.img":
                f.seek(p + 16)
                f.write(struct.pack("<I", crc))
                break
            p += 46 + n + m + k
        else:
            die(f"{apex}: no central directory record for apex_payload.img")
    if zipfile.ZipFile(apex).testzip() is not None:
        die(f"{apex}: a bad entry after the put")
    print(f"put {len(new)} B file system into {apex} (crc {crc:08x})")


def expand(d):
    for n in sorted(os.listdir(d)):
        if not n.endswith(".capex"):
            continue
        p = os.path.join(d, n)
        st = os.stat(p)
        label = os.getxattr(p, "security.selinux")
        out = os.path.join(d, n[:-len(".capex")] + ".apex")
        with zipfile.ZipFile(p) as z, z.open("original_apex") as s, open(out + ".tmp", "wb") as o:
            while b := s.read(1 << 20):
                o.write(b)
        os.chmod(out + ".tmp", st.st_mode & 0o7777)
        os.chown(out + ".tmp", st.st_uid, st.st_gid)
        os.setxattr(out + ".tmp", "security.selinux", label)
        os.rename(out + ".tmp", out)
        os.unlink(p)
        print(n)


def main():
    a = sys.argv[1:]
    if a[:1] == ["fs"] and len(a) == 3:
        i, off = entry(a[1])
        size = fs_size(a[1], off, i.file_size)
        with open(a[1], "rb") as f, open(a[2], "wb") as o:
            f.seek(off)
            o.write(f.read(size))
    elif a[:1] == ["put"] and len(a) == 3:
        put(a[1], a[2])
    elif a[:1] == ["cut"] and len(a) >= 6:
        cut(a[1], a[2], a[3], a[4], a[5:])
    elif a[:1] == ["edit"] and len(a) == 3:
        edit(a[1], a[2])
    elif a[:1] == ["expand"] and len(a) == 2:
        expand(a[1])
    else:
        die("usage: apex.py fs APEX OUT | put APEX NEWFS | cut TAR OUT CUT XML GLOB... | edit TAR XML | expand DIR")


main()
