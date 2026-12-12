#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-2.0-or-later
# Copyright (C) 2026 Aditya Salunkhe
"""Small patches of binaries of the pinned LineageOS builds, each checked by
the input's SHA-256 and the bytes it replaces (guest/distro/android/build.sh):

    patch-bins.py [--release R] NAME IN OUT
    patch-bins.py --list [--release R] NAME...   the patches as NAME@OFFSET, JSON

R is the Android release, 15, 16 or 17 (default 17). The offsets and
explanations below are of 17's build. 16 and 15 have their own offsets (see
TABLES), and libandroid_servers in place of libandroid_runtime.

  init        0x10a844 in HandlePropertySet: `b.eq` (the caller is PID 1)
              -> `b`: selinux.restorecon_recursive is stored as a plain
              property instead of starting init's asynchronous restorecon
              thread, which cannot reach the property socket on this kernel.
              0x127894 in SelinuxSetEnforcement: `b.eq` (already enforcing)
              -> `b`: never security_setenforce(1), which a user build forces;
              the kernel boots permissive and stays so.
  netbpfload  (the tethering APEX's, bound over it from the image) no eBPF
              JIT here: 0xa7d4 `b.ne` -> `b` skips writing bpf_jit_enable and
              bpf_jit_kallsyms; 0xe5c0 `cbnz` -> `b`: a program with no JIT
              image is not a failure (the interpreter runs it); 0xf274 `csel`
              -> `mov w26, wzr`: always the plain objects (the @funcs objects'
              callbacks need a JIT); 0x97cc `b.ne` -> `nop`: no check that the
              objects are on the binary's own device (the bound copy is not).
  libmeminfo  0x15148 in ReadPerProcessGpuMem and 0x15d04 in
              ReadProcessGpuUsageKb: `bl BpfMapRO::abortOnMismatch` -> `nop`:
              gpuMem.bpf does not load (no gpu_mem tracepoint), so its map is
              missing and system_server would abort in its first memory
              snapshot of cached apps; the functions return false instead.
  libandroid_runtime  0x1c5a20: `mov w0, wzr` -> `mov w0, #1` in the
              native behind MicrogUtils.isDebuggable() (a user build says
              false). That gates microG's restricted signature spoofing in
              framework.jar (a package signed with microG's own certificate
              and declaring the fake-signature meta-data gets the Google
              signature in its PackageInfo), without the odex change a
              services.jar patch costs. Side effects, the same gate: system_server
              accepts microG as a location and credential provider, and
              WebViewUpdateService accepts WebView providers older than the
              minimum version.
"""
import hashlib
import json
import sys

TABLES = {
    "17": {
        "init": ("ef7d05700655bd142715564f7c456f0febce0a06ed6cab5a933c5a49af0bea20",
                 [(0x10A844, "c0040054", "26000014"), (0x127894, "20010054", "09000014")]),
        "netbpfload": ("826016e6a73d1d55f5185e56d5eb79c13d6c1283a790838a6d6d566495dcc18e",
                       [(0xA7D4, "a1010054", "0d000014"), (0xE5C0, "f6080035", "47000014"),
                        (0x97CC, "01220054", "1f2003d5"), (0xF274, "fa93881a", "fa031f2a")]),
        "libandroid_runtime": ("7b64f17d321f9f7e968a199e482e6f7452e88e12db2e51481f32d0bcc2711e82",
                               [(0x1C5A20, "e0031f2a", "20008052")]),
        "libmeminfo": ("336257415f5caea904eadf8bac8ef1e0d0e07ec498ac523163f18de893cd5284",
                       [(0x15148, "e0110094", "1f2003d5"), (0x15D04, "f10e0094", "1f2003d5")]),
    },
    "16": {
        "init": ("40ad620dd4f5943bd26e4b414f88a00d7f331b93e2169aca501f3be10d32eb15",
                 [(0x118F58, "c0040054", "26000014"), (0x13622C, "00010054", "08000014")]),
        "netbpfload": ("25719f903c2275ddc44d92f69de9902f0716ef4fbd173cf0662126d2ef4736be",
                       [(0xD20C, "a1010054", "0d000014"), (0x110DC, "f6080035", "47000014")]),
        "libmeminfo": ("f3897bc20f18a816a4613fd42e9cc6aadf15c0def4c464af9bd4b0e9ee5c503e",
                       [(0x1552C, "09100094", "1f2003d5"), (0x160F4, "170d0094", "1f2003d5")]),
        "libandroid_servers": ("b10c07659857199e481168d27590b55b5e93fae7de9d52a5bf9fa83dba81ccbd",
                               [(0xB2DD4, "e0031f2a", "20008052")]),
    },
    "15": {
        "init": ("194f5e63756c11a1d0ef28696455494040f3011b45a3f2b51c88c4b9b9fc7c62",
                 [(0x16E644, "e0070054", "3f000014"), (0x189454, "00010054", "08000014")]),
        "netbpfload": ("f78d6e8d09cc9aae705679f4872ea7faa126b8075cc2b3f41438f8038b3de2f3",
                       [(0xDAAC, "eb020054", "17000014")]),
        "libmeminfo": ("3fd4d750d6f1c66666a5a2aaab5ead9f92629f3449e841ca3a50321a377b17a3",
                       [(0x10E74, "af060094", "1f2003d5"), (0x11970, "f0030094", "1f2003d5")]),
        "libandroid_servers": ("87bae7f193a51269a0f7b3fb0778fba36f871da43d6ae4bb9cd9a297973a73ca",
                               [(0xA80D8, "e0031f2a", "20008052")]),
    },
}
USAGE = "usage: patch-bins.py [--release 15|16|17] NAME IN OUT | --list [--release R] NAME..."


def main():
    a = sys.argv[1:]
    rel = "17"
    if a[:1] == ["--list"]:
        a = a[1:]
        if a[:1] == ["--release"] and len(a) > 1:
            rel, a = a[1], a[2:]
        P = table(rel)
        for n in a:
            if n not in P:
                sys.exit(f"patch-bins.py: no {n} patches for release {rel}")
        print(json.dumps([f"{n}@{at:#x}" for n in a for at, _, _ in P[n][1]]))
        return
    if a[:1] == ["--release"] and len(a) > 1:
        rel, a = a[1], a[2:]
    P = table(rel)
    if len(a) != 3 or a[0] not in P:
        sys.exit(USAGE)
    what, src, dst = a
    d = bytearray(open(src, "rb").read())
    want, edits = P[what]
    h = hashlib.sha256(d).hexdigest()
    if h != want:
        sys.exit(f"patch-bins.py: {src}: sha256 {h}, not the release {rel} {what} these patches are for ({want})")
    for at, old, new in edits:
        o, n = bytes.fromhex(old), bytes.fromhex(new)
        if len(o) != len(n) or bytes(d[at:at + len(o)]) != o:
            sys.exit(f"patch-bins.py: {what}: at {at:#x} expected {old}, found {d[at:at + len(o)].hex()}")
        d[at:at + len(n)] = n
    open(dst, "wb").write(d)
    print(f"{what}: {len(edits)} patches, sha256 {hashlib.sha256(d).hexdigest()}")


def table(rel):
    if rel not in TABLES:
        sys.exit(f"patch-bins.py: no patches for release {rel} (have {' '.join(sorted(TABLES))})")
    return TABLES[rel]


if __name__ == "__main__":
    main()
