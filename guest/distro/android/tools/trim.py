#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-2.0-or-later
# Copyright (C) 2026 Aditya Salunkhe
"""What in the android image's stage names a package the image leaves out,
run by guest/distro/android/build.sh before it removes them:

    trim.py STAGE OUT.json PATH... [--apk-root=NAME=DIR]... [--xml-root=NAME=DIR]...

  packages  of each removed PATH (a file that is not an APK or APEX, such
            as an XML file, a font, a program or its .rc, and a folder with
            no APK, such as kernel modules, name none): an
            app folder's APKs (AndroidManifest.xml
            `package`), an APEX's apex_manifest.pb name, and the APKs under
            each --apk-root=NAME=DIR (a removed APEX's payload, which the
            build mounts at DIR, or what it cuts from virt.apex's payload)
  XML       {system,system_ext,product,vendor,odm}/etc/{permissions,
            sysconfig,default-permissions}, and etc/{permissions,sysconfig,
            default-permissions} under each --xml-root=NAME=DIR (virt.apex's
            payload tree): each element with an attribute that is a removed
            package or one of its components (PACKAGE/CLASS) goes, with its
            lines; a file left with no element goes
  fonts     {system,system_ext,product}/etc/{fonts,font_fallback}.xml: each
            <font> element whose file is a removed font file goes, with its
            lines; a <family> left with no font stops the build
  overlays  {system,system_ext,product,vendor,odm}/overlay: an RRO whose
            target is a removed package, or that is a removed package's own
            (its package is PACKAGE.SUFFIX), goes (its folder too, if it holds
            only the APK)

The kept overlays whose values name a removed package are changed later
(apk-edits, when: tokens). Files are rewritten in place (their mode, owner
and SELinux label stay). OUT.json: packages, removed, edited. Runs as root.
"""
import io
import json
import os
import re
import shutil
import struct
import sys
import xml.etree.ElementTree as ET
import zipfile

PARTS = ("system", "system_ext", "product", "vendor", "odm")
XML_DIRS = [f"{p}/etc/{d}" for p in PARTS for d in ("permissions", "sysconfig", "default-permissions")]
FONT_XMLS = [f"{p}/etc/{f}" for p in ("system", "system_ext", "product") for f in ("fonts.xml", "font_fallback.xml")]
FONTS = (".ttc", ".ttf", ".otf")
TARGET_PACKAGE = 0x01010021                     # android:targetPackage


def die(msg):
    sys.exit(f"trim.py: {msg}")


def axml(data):
    """(element name, {attribute name or resource id: string value}) of each start element of a binary XML."""
    pos, strs, ids, out = 8, [], (), []
    while pos + 8 <= len(data):
        kind, head, size = struct.unpack_from("<HHI", data, pos)
        if kind == 0x0001:
            count, _, flags, start, _ = struct.unpack_from("<IIIII", data, pos + 8)
            strs = []
            for o in struct.unpack_from(f"<{count}I", data, pos + head):
                at = pos + start + o
                if flags & 0x100:
                    for _ in range(2):
                        n = data[at]
                        if n & 0x80:
                            n = ((n & 0x7F) << 8) | data[at + 1]
                            at += 1
                        at += 1
                    strs.append(data[at:at + n].decode("utf-8", "replace"))
                else:
                    n = struct.unpack_from("<H", data, at)[0]
                    strs.append(data[at + 2:at + 2 + 2 * n].decode("utf-16-le", "replace"))
        elif kind == 0x0180:                    # resource ids of the first attribute names
            ids = struct.unpack_from(f"<{(size - head) // 4}I", data, pos + head)
        elif kind == 0x0102:
            ext = pos + head
            _, name, astart, asize, acount = struct.unpack_from("<IIHHH", data, ext)
            attrs = {}
            for i in range(acount):
                a = ext + astart + i * asize
                _, aname, raw = struct.unpack_from("<III", data, a)
                vtype, vdata = data[a + 15], struct.unpack_from("<I", data, a + 16)[0]
                val = strs[raw] if raw != 0xFFFFFFFF else strs[vdata] if vtype == 0x03 else None
                attrs[strs[aname]] = val
                if aname < len(ids):
                    attrs[ids[aname]] = val
            out.append((strs[name], attrs))
        if size < 8:
            break
        pos += size
    return out


def apk_manifest(apk):
    with zipfile.ZipFile(apk) as z:
        return axml(z.read("AndroidManifest.xml"))


def apk_package(apk):
    els = apk_manifest(apk)
    return els[0][1].get("package") if els and els[0][0] == "manifest" else None


def apex_name(apex):
    with zipfile.ZipFile(apex) as z:
        pb = z.read("apex_manifest.pb") if "apex_manifest.pb" in z.namelist() else \
            zipfile.ZipFile(io.BytesIO(z.read("original_apex"))).read("apex_manifest.pb")
    i = 0

    def varint():
        nonlocal i
        n = shift = 0
        while True:
            b = pb[i]
            i += 1
            n |= (b & 0x7F) << shift
            shift += 7
            if not b & 0x80:
                return n
    while i < len(pb):
        tag = varint()
        if tag & 7 == 0:
            varint()
        elif tag & 7 == 2:
            n = varint()
            if tag >> 3 == 1:
                return pb[i:i + n].decode()
            i += n
        else:
            break
    die(f"{apex}: no name in apex_manifest.pb")


def apks(root):
    for d, _, ns in sorted(os.walk(root)):
        for n in sorted(ns):
            if n.endswith(".apk") and os.path.isfile(os.path.join(d, n)):
                yield os.path.join(d, n)


def names(v, pkgs):
    return v is not None and (v in pkgs or v.split("/", 1)[0] in pkgs)


def edit_xml(path, pkgs):
    """Drop each element naming a removed package; returns (elements dropped, file emptied)."""
    text = open(path, encoding="utf-8").read()
    comments = [m.span() for m in re.finditer(r"<!--.*?-->", text, re.S)]
    spans, root = [], None
    for m in re.finditer(r"<([A-Za-z][\w.:-]*)((?:\s+[\w.:-]+\s*=\s*\"[^\"]*\")*)\s*(/?)>", text):
        if any(a <= m.start() < b for a, b in comments):
            continue
        if root is None:
            root = m
            continue
        if any(a <= m.start() < b for a, b in spans):
            continue
        if not any(names(v, pkgs) for v in re.findall(r"\"([^\"]*)\"", m.group(2))):
            continue
        end = m.end()
        if not m.group(3):
            close = re.compile(rf"</{re.escape(m.group(1))}\s*>").search(text, end)
            if not close or re.search(rf"<{re.escape(m.group(1))}[\s>/]", text[end:close.start()]):
                die(f"{path}: no simple end for <{m.group(1)}> at {m.start()}")
            end = close.end()
        a, b = m.start(), end
        line_a = text.rfind("\n", 0, a) + 1
        line_b = text.find("\n", b)
        line_b = len(text) if line_b < 0 else line_b + 1
        if not text[line_a:a].strip() and not text[b:line_b].strip():
            a, b = line_a, line_b
        spans.append((a, b))
    if root is not None and any(names(v, pkgs) for v in re.findall(r"\"([^\"]*)\"", root.group(2))):
        die(f"{path}: the root element names a removed package")
    if not spans:
        return 0, False
    for a, b in sorted(spans, reverse=True):
        text = text[:a] + text[b:]
    doc = ET.fromstring(text.encode("utf-8"))
    left = [e for e in doc.iter() if e is not doc]
    if any(names(v, pkgs) for e in left for v in e.attrib.values()):
        die(f"{path}: an element still names a removed package")
    if not len(doc):
        return len(spans), True
    with open(path, "w", encoding="utf-8") as f:
        f.write(text)
    return len(spans), False


def edit_fonts(path, files):
    """Drop each <font> element whose text is one of FILES; returns the elements dropped."""
    text = open(path, encoding="utf-8").read()
    spans = []
    for m in re.finditer(r"<font\b[^>]*>\s*([^<\s]+)\s*(?:<axis\b[^>]*/>\s*)*</font>", text):
        if m.group(1) not in files:
            continue
        a, b = m.start(), m.end()
        line_a = text.rfind("\n", 0, a) + 1
        line_b = text.find("\n", b)
        line_b = len(text) if line_b < 0 else line_b + 1
        if not text[line_a:a].strip() and not text[b:line_b].strip():
            a, b = line_a, line_b
        spans.append((a, b))
    if not spans:
        return 0
    for a, b in sorted(spans, reverse=True):
        text = text[:a] + text[b:]
    doc = ET.fromstring(text.encode("utf-8"))
    for e in doc.iter("font"):
        if (e.text or "").strip() in files:
            die(f"{path}: a <font> still names a removed font")
    for e in doc.iter("family"):
        if e.find("font") is None:
            die(f"{path}: a <family> is left with no font")
    with open(path, "w", encoding="utf-8") as f:
        f.write(text)
    return len(spans)


def main():
    args = sys.argv[1:]
    roots = [a[len("--apk-root="):].split("=", 1) for a in args if a.startswith("--apk-root=")]
    xml_roots = [a[len("--xml-root="):].split("=", 1) for a in args if a.startswith("--xml-root=")]
    pos = [a for a in args if not a.startswith(("--apk-root=", "--xml-root="))]
    if len(pos) < 3:
        die("usage: trim.py STAGE OUT.json PATH... [--apk-root=NAME=DIR]... [--xml-root=NAME=DIR]...")
    stage, out, gone = pos[0].rstrip("/"), pos[1], pos[2:]
    res = {"packages": {}, "removed": [], "edited": []}

    for g in gone:
        p = os.path.join(stage, g)
        if (os.path.isfile(p) and not p.endswith((".apk", ".apex"))) or (os.path.isdir(p) and not any(apks(p))):
            res["packages"][f"/{g}"] = []
            continue
        if os.path.isdir(p):
            got = [apk_package(a) for a in apks(p)]
        elif p.endswith(".apex"):
            got = [apex_name(p)]
        elif p.endswith(".apk"):
            got = [apk_package(p)]
        else:
            die(f"/{g}: not an app folder, APK or APEX")
        if None in got or not got:
            die(f"/{g}: no package")
        res["packages"][f"/{g}"] = got
    for name, r in roots:
        res["packages"][f"/{name}"] = [apk_package(a) for a in apks(r)]
    pkgs = {p for ps in res["packages"].values() for p in ps}
    for k, v in res["packages"].items():
        print(f"packages {k}: {' '.join(v) or '-'}")

    tops = [(stage, os.path.join(stage, d), "") for d in XML_DIRS] + [
        (r.rstrip("/"), os.path.join(r, "etc", d), f"/{name}:") for name, r in xml_roots
        for d in ("permissions", "sysconfig", "default-permissions")]
    for root, top, label in tops:
        for x, _, ns in sorted(os.walk(top)):
            for n in sorted(ns):
                f = os.path.join(x, n)
                if not n.endswith(".xml") or os.path.islink(f):
                    continue
                k, empty = edit_xml(f, pkgs)
                rel = label + f[len(root):]
                if empty:
                    os.remove(f)
                    res["removed"].append(rel)
                    print(f"removed {rel} ({k} element(s), all naming removed packages)")
                elif k:
                    res["edited"].append(rel)
                    print(f"edited {rel}: {k} element(s) naming removed packages")

    fonts = {os.path.basename(g) for g in gone if g.endswith(FONTS)}
    for x in FONT_XMLS if fonts else ():
        f = os.path.join(stage, x)
        if os.path.isfile(f) and not os.path.islink(f) and (k := edit_fonts(f, fonts)):
            res["edited"].append(f"/{x}")
            print(f"edited /{x}: {k} font element(s) of removed fonts")

    for part in PARTS:
        for a in list(apks(os.path.join(stage, part, "overlay"))):
            els = apk_manifest(a)
            pkg = els[0][1].get("package") if els else None
            ov = next((at for n, at in els if n == "overlay"), None)
            if ov is None:
                continue
            target = ov.get(TARGET_PACKAGE, ov.get("targetPackage"))
            own = next((p for p in pkgs if pkg and pkg.startswith(p + ".")), None)
            if target not in pkgs and not own:
                continue
            d = os.path.dirname(a)
            gone_path = d if os.listdir(d) == [os.path.basename(a)] and os.path.basename(d) != "overlay" else a
            if os.path.isdir(gone_path):
                shutil.rmtree(gone_path)
            else:
                os.remove(gone_path)
            rel = gone_path[len(stage):]
            res["removed"].append(rel)
            why = f"target {target}" if target in pkgs else f"{own}'s own overlay"
            print(f"removed {rel} (overlay {pkg}: {why})")

    with open(out, "w") as h:
        json.dump(res, h, indent=1)


main()
