#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-2.0-or-later
# Copyright (C) 2026 Aditya Salunkhe
"""The image chunks that traced restores read, as the hot and app sets of
image-remap.py.

    chunk-trace.py [--path PATH] OUT_DIR LOG...

Each LOG is a read log of a served page (READ_LOG): one "MS METHOD PATH
RANGE ..." line per request (MS: when it arrived), written when its
response ends, with the marker lines "# hot-end" and "# apps-end". The
sections follow the order of the lines, not MS: a range still in flight
at "# hot-end" is written after it, so it counts as an app read. Only GET
lines of the image (PATH, default /files/distros/android.erofs) with one
"bytes=A-B" range count, and each marks every 256 KiB chunk it touches;
any other image GET (no range, an open-ended or suffix range, several
ranges) is skipped with a warning on stderr. A chunk read before
"# hot-end" in any log is hot; one read between "# hot-end" and
"# apps-end" in any log, and not hot, is an app chunk; lines after
"# apps-end" are ignored. A log without "# hot-end" is an error.

Writes OUT_DIR/hot.txt and OUT_DIR/apps.txt, one guest chunk index per line,
in first-read order: the time since that log's first image read, the
earliest over all logs, ties by index.
"""
import os
import re
import sys

CHUNK = 262144
IMAGE = "/files/distros/android.erofs"
LINE = re.compile(r"(\d+) (\S+) (\S+) (\S+)")
RANGE = re.compile(r"bytes=(\d+)-(\d+)$")


def read_log(log, image):
    """The log's hot and app sections: chunk -> its first read, in ms since the log's first image read."""
    reads = ([], [])
    section = 0
    skipped = []
    with open(log, encoding="utf-8") as f:
        for n, line in enumerate(f, 1):
            line = line.strip()
            if line == "# hot-end" or line == "# apps-end":
                if line != ("# hot-end", "# apps-end")[section]:
                    raise SystemExit(f"chunk-trace: {log}:{n}: {line!r} out of order "
                                     "(one '# hot-end', then one '# apps-end')")
                section += 1
                if section == 2:
                    break
                continue
            m = LINE.match(line)
            if not m or m[2] != "GET" or m[3] != image:
                continue
            r = RANGE.match(m[4])
            if r and int(r[2]) >= int(r[1]):
                reads[section].append((int(m[1]), int(r[1]) // CHUNK, int(r[2]) // CHUNK))
            else:
                skipped.append(f"{n}: {m[4]}")
    if section == 0:
        raise SystemExit(f"chunk-trace: {log}: no '# hot-end' marker line")
    if skipped:
        print(f"chunk-trace: warning: {log}: {len(skipped)} image GETs without one closed range skipped "
              f"(line: range): {', '.join(skipped[:5])}{' ...' if len(skipped) > 5 else ''}", file=sys.stderr)
    t0 = min((t for rs in reads for t, _, _ in rs), default=0)
    sets = ({}, {})
    for rs, first in zip(reads, sets):
        for t, a, b in rs:
            for c in range(a, b + 1):
                first[c] = min(t - t0, first.get(c, t - t0))
    return sets


def main():
    args = sys.argv[1:]
    image = IMAGE
    if args[:1] == ["--path"] and len(args) > 1:
        image, args = args[1], args[2:]
    if len(args) < 2:
        raise SystemExit(__doc__)
    out, logs = args[0], args[1:]
    hot, apps = {}, {}
    for log in logs:
        h, a = read_log(log, image)
        for c, t in h.items():
            hot[c] = min(t, hot.get(c, t))
        for c, t in a.items():
            apps[c] = min(t, apps.get(c, t))
    apps = {c: t for c, t in apps.items() if c not in hot}
    os.makedirs(out, exist_ok=True)
    for name, first in (("hot.txt", hot), ("apps.txt", apps)):
        with open(os.path.join(out, name), "w", encoding="utf-8") as f:
            f.write("".join(f"{c}\n" for c in sorted(first, key=lambda c: (first[c], c))))
    print(f"chunk-trace: {len(hot)} hot chunks, {len(apps)} app chunks from {len(logs)} logs")


if __name__ == "__main__":
    main()
