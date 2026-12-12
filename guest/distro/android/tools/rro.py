#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-2.0-or-later
# Copyright (C) 2026 Aditya Salunkhe
"""A static resource overlay (RRO) the android image adds, compiled from its
source without aapt2 (guest/distro/android/build.sh, overlays/):

    rro.py [--sdk N] SRC.xml OUT.apk  N replaces the source's sdk.
                                    OUT unsigned, resources.arsc stored and
                                    4-byte aligned (apk.py sign signs it)

SRC is aapt2's values vocabulary in one file:

    <overlay package="P" target="T" priority="N" sdk="S">
      <resources>                   the default configuration
        <dimen name="D">32sp</dimen>
        <style name="S" parent="">
          <item name="android:ATTR">VALUE</item>
        </style>
      </resources>
      <resources config="sw600dp">  one more configuration
        <dimen name="D">115sp</dimen>
      </resources>
    </overlay>

It writes the manifest aapt2 would (package P, versionCode 1, minSdk and
targetSdk S, no code, <overlay android:targetPackage="T" isStatic="true"
priority="N">) and the table: dimensions (whole px, dp or sp) and styles
with no parent whose items are the framework attributes in ATTRS, each
VALUE a string, a float, a dimension, @dimen/D of this overlay or a
framework colour in COLORS. Anything else is refused. The bytes follow from
SRC alone (fixed zip times, aapt2's chunk layout).
"""
import os
import re
import struct
import sys
import xml.etree.ElementTree as ET
import zlib

sys.dont_write_bytecode = True                  # no __pycache__ in the source tree
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import arsc  # noqa: E402

ANDROID_NS = "http://schemas.android.com/apk/res/android"
# The framework's public attribute ids (android.R.attr) this compiler knows, with the kind of value each takes.
ATTRS = {
    "hasCode": (0x0101000C, "bool"),
    "priority": (0x0101001C, "int"),
    "targetPackage": (0x01010021, "string"),
    "textSize": (0x01010095, "dimension"),
    "textColor": (0x01010098, "color"),
    "minSdkVersion": (0x0101020C, "int"),
    "versionCode": (0x0101021B, "int"),
    "versionName": (0x0101021C, "string"),
    "targetSdkVersion": (0x01010270, "int"),
    "fontFamily": (0x010103AC, "string"),
    "letterSpacing": (0x010104B6, "float"),
    "fontFeatureSettings": (0x010104B7, "string"),
    "isStatic": (0x0101055A, "bool"),
}
COLORS = {"system_on_primary_container_light": 0x0106005F}     # android.R.color
UNITS = {"px": 0, "dp": 1, "dip": 1, "sp": 2}
T_REF, T_STRING, T_FLOAT, T_DIMEN, T_INT, T_BOOL = 0x01, 0x03, 0x04, 0x05, 0x10, 0x12
SW = 0x2000                                     # a typeSpec's smallest-screen-width configuration flag


def die(msg):
    sys.exit(f"rro.py: {msg}")


def dimension(text):
    m = re.fullmatch(r"(\d+)(px|dip|dp|sp)", text)
    if not m or int(m[1]) >= 1 << 23:
        die(f"{text!r} is not a whole px, dp or sp dimension")
    return (int(m[1]) << 8) | UNITS[m[2]]       # radix 23p0, as aapt2 writes a whole number


def pool16(strs):
    """A UTF-16 string pool, as aapt2 writes a type pool and a manifest's."""
    data, offs = b"", []
    for s in strs:
        u = s.encode("utf-16-le")
        if len(u) // 2 >= 0x8000:
            die("a string too long")
        offs.append(len(data))
        data += struct.pack("<H", len(u) // 2) + u + b"\0\0"
    data += b"\0" * (-len(data) % 4)
    start = 28 + 4 * len(strs)
    return struct.pack("<HHIIIIII", 0x0001, 28, start + len(data), len(strs), 0, 0, start, 0) + \
        struct.pack(f"<{len(strs)}I", *offs) + data


def parse(path):
    root = ET.parse(path).getroot()
    if root.tag != "overlay" or set(root.attrib) != {"package", "target", "priority", "sdk"}:
        die(f"{path}: the root must be <overlay package target priority sdk>")
    configs = []                                # (smallest width or 0, [(type, name, value)])
    for res in root:
        cfg = res.get("config", "")
        m = re.fullmatch(r"sw(\d+)dp", cfg)
        if res.tag != "resources" or set(res.attrib) - {"config"} or cfg and not m:
            die(f"{path}: <resources> with no config or config=\"swNdp\" only")
        items = []
        for e in res:
            if e.tag == "dimen" and set(e.attrib) == {"name"}:
                items.append(("dimen", e.get("name"), dimension((e.text or "").strip())))
            elif e.tag == "style" and set(e.attrib) == {"name", "parent"} and e.get("parent") == "":
                vals = []
                for it in e:
                    attr = it.get("name", "")
                    if it.tag != "item" or not attr.startswith("android:") or attr[8:] not in ATTRS:
                        die(f"{path}: style {e.get('name')}: item {attr!r} is not one of the attributes this compiler knows")
                    vals.append((ATTRS[attr[8:]], (it.text or "").strip()))
                items.append(("style", e.get("name"), vals))
            else:
                die(f"{path}: <{e.tag}> is not a <dimen name> or a <style name parent=\"\">")
        configs.append((int(m[1]) if m else 0, items))
    if not configs or configs[0][0]:
        die(f"{path}: the first <resources> must be the default configuration")
    return root.attrib, configs


def table(package, configs):
    types = [t for t in ("dimen", "style") if any(t == k for _, items in configs for k, _, _ in items)]
    names = {t: [] for t in types}
    for _, items in configs:
        for t, name, _ in items:
            if name not in names[t]:
                names[t].append(name)
    keys = [n for t in types for n in names[t]]
    rid = {(t, n): 0x7F000000 | (types.index(t) + 1) << 16 | i for t in types for i, n in enumerate(names[t])}
    strs = []

    def value(kind, text):
        if text.startswith("@android:color/") and kind == "color" and text[15:] in COLORS:
            return T_REF, COLORS[text[15:]]
        if text.startswith("@dimen/") and kind == "dimension" and ("dimen", text[7:]) in rid:
            return T_REF, rid["dimen", text[7:]]
        if text.startswith("@") or text.startswith("?") or kind in ("color", "bool", "int"):
            die(f"value {text!r}: not one this compiler writes for a {kind} attribute")
        if kind == "dimension":
            return T_DIMEN, dimension(text)
        if kind == "float":
            return T_FLOAT, struct.unpack("<I", struct.pack("<f", float(text)))[0]
        if text not in strs:
            strs.append(text)
        return T_STRING, strs.index(text)

    chunks = []
    for ti, t in enumerate(types, 1):
        per = [(sw, [(n, v) for k, n, v in items if k == t]) for sw, items in configs]
        per = [(sw, ents) for sw, ents in per if ents]
        flags = [SW if any(sw for sw, ents in per if n in dict(ents)) else 0 for n in names[t]]
        chunks.append(struct.pack("<HHIBBHI", 0x0202, 16, 16 + 4 * len(flags), ti, 0, len(per), len(flags)) +
                      struct.pack(f"<{len(flags)}I", *flags))
        for sw, ents in per:
            byname, body, offs = dict(ents), b"", []
            for n in names[t]:
                if n not in byname:
                    offs.append(arsc.NO32)
                    continue
                offs.append(len(body))
                key = keys.index(n)
                if t == "dimen":
                    body += struct.pack("<HHI", 8, 0, key) + struct.pack("<HBBI", 8, 0, T_DIMEN, byname[n])
                else:
                    its = sorted((a, value(kind, text)) for (a, kind), text in byname[n])
                    body += struct.pack("<HHIII", 16, 1, key, 0, len(its)) + b"".join(
                        struct.pack("<IHBBI", a, 8, 0, vt, vd) for a, (vt, vd) in its)
            cfg = bytearray(64)
            struct.pack_into("<I", cfg, 0, 64)
            struct.pack_into("<H", cfg, 30, sw)
            head = 20 + 64
            start = head + 4 * len(offs)
            chunks.append(struct.pack("<HHIBBHII", 0x0201, head, start + len(body), ti, 0, 0, len(offs), start) +
                          bytes(cfg) + struct.pack(f"<{len(offs)}I", *offs) + body)
    tpool, kpool = pool16(types), arsc.pool_write(keys, 0x100)
    name = package.encode("utf-16-le")
    if len(name) > 254:
        die("a package name over 127 characters")
    pkg_head = struct.pack("<HHIi", 0x0200, 288, 0, 0x7F) + name.ljust(256, b"\0") + \
        struct.pack("<IIIII", 288, 0, 288 + len(tpool), 0, 0)
    pkg = pkg_head + tpool + kpool + b"".join(chunks)
    pkg = pkg[:4] + struct.pack("<I", len(pkg)) + pkg[8:]
    vpool = arsc.pool_write(strs, 0x100)
    return struct.pack("<HHII", 0x0002, 12, 12 + len(vpool) + len(pkg), 1) + vpool + pkg


def manifest(a):
    """The binary AndroidManifest.xml: attribute names first in the pool, in resource id order (the resource map)."""
    sdk, prio = int(a["sdk"]), int(a["priority"])
    elems = [
        ("manifest", [("versionCode", 1), ("versionName", "1"), (None, "package", a["package"])]),
        ("uses-sdk", [("minSdkVersion", sdk), ("targetSdkVersion", sdk)]),
        ("application", [("hasCode", False)]),
        ("overlay", [("priority", prio), ("targetPackage", a["target"]), ("isStatic", True)]),
    ]
    attrs = sorted({n for _, at in elems for n, *_ in at if n}, key=lambda n: ATTRS[n][0])
    strs = attrs + ["android", ANDROID_NS, "package"] + [e for e, _ in elems]

    def s(x):
        if x not in strs:
            strs.append(x)
        return strs.index(x)

    nodes, line = [], 1
    nodes.append(struct.pack("<HHIIIII", 0x0100, 16, 24, line, NO, s("android"), s(ANDROID_NS)))
    for depth, (tag, at) in enumerate(elems):
        recs = []
        for item in at:
            if item[0] is None:
                _, n, v = item
                recs.append((1 << 32, struct.pack("<IIIHBBI", NO, s(n), s(v), 8, 0, T_STRING, s(v))))
                continue
            n, v = item
            rid, kind = ATTRS[n]
            if kind == "string":
                rec = (s(v), T_STRING, s(v))
            elif kind == "bool":
                rec = (NO, T_BOOL, 0xFFFFFFFF if v else 0)
            else:
                rec = (NO, T_INT, v)
            recs.append((rid, struct.pack("<IIIHBBI", s(ANDROID_NS), s(n), rec[0], 8, 0, rec[1], rec[2])))
        recs.sort(key=lambda r: r[0])
        nodes.append(struct.pack("<HHIIIIIHHHHHH", 0x0102, 16, 36 + 20 * len(recs), line, NO, NO, s(tag), 20, 20,
                                 len(recs), 0, 0, 0) + b"".join(r for _, r in recs))
        if depth:
            nodes.append(struct.pack("<HHIIIII", 0x0103, 16, 24, line, NO, NO, s(tag)))
        line += 1
    nodes.append(struct.pack("<HHIIIII", 0x0103, 16, 24, line, NO, NO, s("manifest")))
    nodes.append(struct.pack("<HHIIIII", 0x0101, 16, 24, line, NO, s("android"), s(ANDROID_NS)))
    pool = pool16(strs)
    resmap = struct.pack("<HHI", 0x0180, 8, 8 + 4 * len(attrs)) + struct.pack(f"<{len(attrs)}I", *(ATTRS[n][0] for n in attrs))
    body = pool + resmap + b"".join(nodes)
    return struct.pack("<HHI", 0x0003, 8, 8 + len(body)) + body


NO = 0xFFFFFFFF
DOS_DATE = 0x0021                               # 1980-01-01 00:00, as zipalign and apksigner leave it


def zip_write(path, files):
    """A zip of stored entries, each one's data 4-byte aligned by zipalign's extra field (0xD935)."""
    out, central = bytearray(), bytearray()
    for name, data in files:
        n = name.encode()
        at = len(out) + 30 + len(n)
        pad = -(at + 6) % 4
        extra = struct.pack("<HHH", 0xD935, 2 + pad, 4) + b"\0" * pad
        crc = zlib.crc32(data)
        fields = struct.pack("<HHHHHIII", 20, 0, 0, 0, DOS_DATE, crc, len(data), len(data))
        central += struct.pack("<I", 0x02014B50) + struct.pack("<H", 20) + fields + \
            struct.pack("<HHHHHII", len(n), len(extra), 0, 0, 0, 0, len(out)) + n + extra
        out += struct.pack("<I", 0x04034B50) + fields + struct.pack("<HH", len(n), len(extra)) + n + extra + data
    end = struct.pack("<IHHHHIIH", 0x06054B50, 0, 0, len(files), len(files), len(central), len(out), 0)
    with open(path, "wb") as f:
        f.write(bytes(out + central + end))


def main():
    a = sys.argv[1:]
    sdk = None
    if a[:1] == ["--sdk"] and len(a) > 1:
        sdk, a = a[1], a[2:]
    if len(a) != 2 or sdk is not None and not sdk.isdigit():
        sys.exit(__doc__)
    attrib, configs = parse(a[0])
    if sdk is not None:
        attrib["sdk"] = sdk
    zip_write(a[1], [("AndroidManifest.xml", manifest(attrib)), ("resources.arsc", table(attrib["package"], configs))])


if __name__ == "__main__":
    main()
