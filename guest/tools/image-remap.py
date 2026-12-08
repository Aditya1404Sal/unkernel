#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-2.0-or-later
# Copyright (C) 2026 Aditya Salunkhe
"""An image with its chunks in another order, so that a page downloads the
chunks a restore reads first, first (js/core/remap.ts reads it through the
chunk map).

    image-remap.py IMAGE HOT APPS OUT_IMAGE

HOT and APPS are chunk-trace.py's hot.txt and apps.txt (guest chunk
indexes of 256 KiB, one per line). The served order is guest chunk 0 (it
holds the distro header), the hot chunks, the app chunks, then every other
chunk in image order; a chunk listed twice goes where it is first listed,
and a short last chunk stays last. Writes OUT_IMAGE and
OUT_IMAGE.remap.json: {"chunkSize": 262144, "served": [...], "front": F,
"apps": A, "imageSha256": H}, where served[g] is the served chunk of guest
chunk g, F the bytes of chunk 0 and the hot chunks, A the bytes of the app
chunks (a short last chunk is counted in neither), and H the SHA-256 of
IMAGE: the image the guest sees, which a snapshot is matched to.
"""
import hashlib
import json
import os
import sys

CHUNK = 262144


def read_set(path, n):
    out = []
    with open(path, encoding="utf-8") as f:
        for i, line in enumerate(f, 1):
            line = line.strip()
            if not line:
                continue
            if not (line.isascii() and line.isdigit()):
                raise SystemExit(f"image-remap: {path}:{i}: {line!r} is not a chunk index")
            if int(line) >= n:
                raise SystemExit(f"image-remap: {path}:{i}: chunk {line} is past the image's last chunk {n - 1}")
            out.append(int(line))
    return out


def main():
    if len(sys.argv) != 5:
        raise SystemExit(__doc__)
    img, hot_txt, apps_txt, out = sys.argv[1:]
    size = os.path.getsize(img)
    if not size:
        raise SystemExit(f"image-remap: {img}: empty")
    n = -(-size // CHUNK)
    short = n - 1 if size % CHUNK else -1
    order, placed = [], bytearray(n)

    def place(chunks):
        k = 0
        for c in chunks:
            if not placed[c] and c != short:
                placed[c] = 1
                order.append(c)
                k += 1
        return k

    front = place([0]) + place(read_set(hot_txt, n))
    apps = place(read_set(apps_txt, n))
    place(range(n))
    if short >= 0:
        order.append(short)
    served = [0] * n
    for s, g in enumerate(order):
        served[g] = s

    # Chunk by chunk in image order (the image is a few GB), each written at its served place and hashed.
    h = hashlib.sha256()
    with open(img, "rb") as src, open(out + ".tmp", "wb") as dst:
        for g in range(n):
            buf = src.read(CHUNK)
            if len(buf) != min(CHUNK, size - g * CHUNK):
                raise SystemExit(f"image-remap: {img}: chunk {g} is short (the file changed?)")
            h.update(buf)
            dst.seek(served[g] * CHUNK)
            dst.write(buf)
    with open(out + ".remap.json.tmp", "w", encoding="utf-8") as f:
        m = {"chunkSize": CHUNK, "served": served, "front": front * CHUNK, "apps": apps * CHUNK, "imageSha256": h.hexdigest()}
        json.dump(m, f, separators=(",", ":"))
        f.write("\n")
    os.replace(out + ".tmp", out)
    os.replace(out + ".remap.json.tmp", out + ".remap.json")
    print(f"image-remap: {n} chunks, front {front} ({front * CHUNK} bytes), apps {apps} ({apps * CHUNK} bytes)")


if __name__ == "__main__":
    main()
