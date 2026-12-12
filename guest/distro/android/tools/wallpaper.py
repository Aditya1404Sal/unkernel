#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-2.0-or-later
# Copyright (C) 2026 Aditya Salunkhe
"""The android image's two wallpapers, 1440x2560 RGB PNGs made at build time
(guest/distro/android/build.sh, from version.sh's ANDROID_WALL_LIGHT and
ANDROID_WALL_DARK):

    wallpaper.py PALETTE OUT.png    a gradient made by code (soft colour
                                    fields with a Gaussian falloff over a
                                    vertical base, mixed in linear light,
                                    with a 4x4 ordered dither against
                                    banding) in one of the PALETTES: dawn
                                    (peach, lavender and mint: the light
                                    look's unless the version sets one),
                                    teal-day and teal-night (16's),
                                    ember-day and ember-night (15's),
                                    ocean-night
    wallpaper.py crop IN.png OUT.png X Y W H
                                    the rectangle X Y W H of IN (8-bit RGB
                                    or RGBA, not interlaced), box-filtered
                                    to 1440x2560: the dark look's unless the
                                    version sets one
    wallpaper.py names              the palettes, on one line

Rounding is JavaScript's Math.round (halves up), as in the tools the looks
were chosen with. OUT's rows use the Up filter and its zlib stream is stored
blocks, so its bytes follow from the pixels alone, not from the host's zlib
(the image's erofs compresses them).
"""
import math
import struct
import sys
import zlib

W, H = 1440, 2560

# A palette: a vertical base from TOP to BOTTOM, then each field (centre x, y as fractions of the width and the
# height, radii as fractions of the width, colour, strength) mixed over it. The lock screen clock's seed colour in
# rootfs/usr/lib/kw-android/look.sh (-13881534, #2c2f42) is dawn's accent2_800: it changes with DAWN_*.
DAWN_TOP, DAWN_BOTTOM = "#f6efe9", "#e9e4f7"
DAWN_FIELDS = [
    (0.90, 0.12, 0.80, 0.55, "#ffc2a8", 0.90),
    (0.05, 0.45, 0.85, 0.65, "#b9c6ff", 0.85),
    (0.80, 0.85, 0.75, 0.55, "#a6e3d0", 0.80),
    (0.20, 1.05, 0.60, 0.40, "#e7b6f0", 0.60),
]
# The others place their fields as dawn does: the teal pair is 16's, the ember pair 15's.
PALETTES = {
    "dawn": (DAWN_TOP, DAWN_BOTTOM, DAWN_FIELDS),
    "teal-day": ("#eef8f3", "#e2f1f8", [
        (0.90, 0.12, 0.80, 0.55, "#8fe0c4", 0.90),
        (0.05, 0.45, 0.85, 0.65, "#9fd2f5", 0.85),
        (0.80, 0.85, 0.75, 0.55, "#cdeea0", 0.80),
        (0.20, 1.05, 0.60, 0.40, "#86d9de", 0.60),
    ]),
    "teal-night": ("#0a1a1b", "#07121c", [
        (0.90, 0.12, 0.80, 0.55, "#0f5a50", 0.80),
        (0.05, 0.45, 0.85, 0.65, "#123c66", 0.75),
        (0.80, 0.85, 0.75, 0.55, "#1d6b4c", 0.70),
        (0.20, 1.05, 0.60, 0.40, "#0c3a4a", 0.60),
    ]),
    "ember-day": ("#fff4ea", "#fde9ee", [
        (0.90, 0.12, 0.80, 0.55, "#ffb08f", 0.90),
        (0.05, 0.45, 0.85, 0.65, "#ffd88a", 0.85),
        (0.80, 0.85, 0.75, 0.55, "#f5a3c0", 0.80),
        (0.20, 1.05, 0.60, 0.40, "#ffc59a", 0.60),
    ]),
    "ember-night": ("#1a0f0c", "#140b15", [
        (0.90, 0.12, 0.80, 0.55, "#6e2a18", 0.80),
        (0.05, 0.45, 0.85, 0.65, "#7a4a10", 0.70),
        (0.80, 0.85, 0.75, 0.55, "#5a1d3e", 0.70),
        (0.20, 1.05, 0.60, 0.40, "#3c1410", 0.60),
    ]),
    "ocean-night": ("#0a0f20", "#060a18", [
        (0.90, 0.12, 0.80, 0.55, "#1c3f8f", 0.80),
        (0.05, 0.45, 0.85, 0.65, "#0f6688", 0.70),
        (0.80, 0.85, 0.75, 0.55, "#33287a", 0.70),
        (0.20, 1.05, 0.60, 0.40, "#0b2a55", 0.60),
    ]),
}
BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5]


def js_round(v):
    return math.floor(v + 0.5)


def hex_rgb(h):
    return [int(h[i:i + 2], 16) for i in (1, 3, 5)]


def lin(c):
    c /= 255
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def srgb(v):
    v = max(0, min(1, v))
    return 255 * (v * 12.92 if v <= 0.0031308 else 1.055 * v ** (1 / 2.4) - 0.055)


def gradient(top, bottom, fields):
    top, bottom = [lin(c) for c in hex_rgb(top)], [lin(c) for c in hex_rgb(bottom)]
    fields = [(x, y, rx, ry, [lin(c) for c in hex_rgb(col)], a) for x, y, rx, ry, col, a in fields]
    out = bytearray(W * H * 3)
    o = 0
    for y in range(H):
        t = y / (H - 1)
        base = [top[i] * (1 - t) + bottom[i] * t for i in range(3)]
        for x in range(W):
            col = base
            for fx, fy, rx, ry, fc, a in fields:
                dx, dy = (x / W - fx) / rx, (y / W - fy * (H / W)) / ry
                w = a * math.exp(-2.2 * (dx * dx + dy * dy))
                col = [col[i] * (1 - w) + fc[i] * w for i in range(3)]
            d = (BAYER[(y & 3) * 4 + (x & 3)] + 0.5) / 16 - 0.5
            for i in range(3):
                out[o + i] = max(0, min(255, js_round(srgb(col[i]) + d)))
            o += 3
    return out


def png_read(path):
    """An 8-bit RGB or RGBA PNG's pixels as RGB rows: (width, height, bytes)."""
    d = open(path, "rb").read()
    if d[:8] != b"\x89PNG\r\n\x1a\n":
        sys.exit(f"wallpaper.py: {path}: not a PNG")
    p, idat, head = 8, b"", None
    while p < len(d):
        n, kind = struct.unpack_from(">I4s", d, p)
        if kind == b"IHDR":
            head = struct.unpack_from(">IIBBBBB", d, p + 8)
        elif kind == b"IDAT":
            idat += d[p + 8:p + 8 + n]
        p += 12 + n
    w, h, depth, ctype, _, _, interlace = head
    if depth != 8 or ctype not in (2, 6) or interlace:
        sys.exit(f"wallpaper.py: {path}: not an 8-bit RGB or RGBA PNG without interlacing")
    bpp = 3 if ctype == 2 else 4
    raw, stride = zlib.decompress(idat), w * bpp
    rgb, prev = bytearray(w * h * 3), bytearray(stride)
    for y in range(h):
        p = y * (stride + 1)
        f, line = raw[p], bytearray(raw[p + 1:p + 1 + stride])
        if f == 1:
            for i in range(bpp, stride):
                line[i] = (line[i] + line[i - bpp]) & 255
        elif f == 2:
            for i in range(stride):
                line[i] = (line[i] + prev[i]) & 255
        elif f == 3:
            for i in range(stride):
                line[i] = (line[i] + ((line[i - bpp] if i >= bpp else 0) + prev[i]) // 2) & 255
        elif f == 4:
            for i in range(stride):
                a, b = (line[i - bpp] if i >= bpp else 0), prev[i]
                c = prev[i - bpp] if i >= bpp else 0
                pa, pb, pc = abs(b - c), abs(a - c), abs(a + b - 2 * c)
                line[i] = (line[i] + (a if pa <= pb and pa <= pc else b if pb <= pc else c)) & 255
        elif f:
            sys.exit(f"wallpaper.py: {path}: row {y} has filter {f}")
        rgb[y * w * 3:(y + 1) * w * 3] = line if bpp == 3 else bytes(b for i, b in enumerate(line) if i % 4 != 3)
        prev = line
    return w, h, rgb


def crop(path, x0, y0, cw, ch):
    sw, sh, src = png_read(path)
    if x0 < 0 or y0 < 0 or x0 + cw > sw or y0 + ch > sh:
        sys.exit(f"wallpaper.py: {x0} {y0} {cw}x{ch} is not inside {path}'s {sw}x{sh}")
    sx, sy = cw / W, ch / H
    out = bytearray(W * H * 3)
    for y in range(H):
        ya = y0 + math.floor(y * sy)
        yb = max(ya + 1, y0 + math.floor((y + 1) * sy))
        for x in range(W):
            xa = x0 + math.floor(x * sx)
            xb = max(xa + 1, x0 + math.floor((x + 1) * sx))
            s, n = [0, 0, 0], (yb - ya) * (xb - xa)
            for yy in range(ya, yb):
                for xx in range(xa, xb):
                    o = (yy * sw + xx) * 3
                    s[0] += src[o]
                    s[1] += src[o + 1]
                    s[2] += src[o + 2]
            o = (y * W + x) * 3
            for i in range(3):
                out[o + i] = (2 * s[i] + n) // (2 * n)          # Math.round(s / n): halves up
    return out


def png_write(path, rgb):
    row = W * 3
    raw = bytearray()
    for y in range(H):
        cur, up = rgb[y * row:(y + 1) * row], rgb[(y - 1) * row:y * row] if y else bytes(row)
        raw.append(2)
        raw += bytes((a - b) & 255 for a, b in zip(cur, up))
    z = bytearray(b"\x78\x01")                                  # zlib header: deflate, no compression level
    for i in range(0, len(raw), 0xFFFF):
        blk = raw[i:i + 0xFFFF]
        z += bytes([i + 0xFFFF >= len(raw)]) + struct.pack("<HH", len(blk), len(blk) ^ 0xFFFF) + blk
    z += struct.pack(">I", zlib.adler32(raw))

    def chunk(kind, data):
        return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))
    ihdr = struct.pack(">IIBBBBB", W, H, 8, 2, 0, 0, 0)
    with open(path, "wb") as f:
        f.write(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", bytes(z)) + chunk(b"IEND", b""))


def main():
    a = sys.argv[1:]
    if len(a) == 2 and a[0] in PALETTES:
        png_write(a[1], gradient(*PALETTES[a[0]]))
    elif a[:1] == ["crop"] and len(a) == 7:
        png_write(a[2], crop(a[1], *map(int, a[3:])))
    elif a == ["names"]:
        print(" ".join(PALETTES))
    else:
        sys.exit(__doc__)


if __name__ == "__main__":
    main()
