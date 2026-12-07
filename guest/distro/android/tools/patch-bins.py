#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-2.0-or-later
# Copyright (C) 2026 Aditya Salunkhe
"""Small patches of four LineageOS 24 binaries of the pinned build, each
checked by the input's SHA-256 and the bytes it replaces
(guest/distro/android/build.sh):

    patch-bins.py init|netbpfload|libmeminfo|libandroid_runtime IN OUT
    patch-bins.py --list NAME...       the patches as NAME@OFFSET, JSON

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

P = {
    "init": ("ef7d05700655bd142715564f7c456f0febce0a06ed6cab5a933c5a49af0bea20",
             [(0x10A844, "c0040054", "26000014"), (0x127894, "20010054", "09000014")]),
    "netbpfload": ("826016e6a73d1d55f5185e56d5eb79c13d6c1283a790838a6d6d566495dcc18e",
                   [(0xA7D4, "a1010054", "0d000014"), (0xE5C0, "f6080035", "47000014"),
                    (0x97CC, "01220054", "1f2003d5"), (0xF274, "fa93881a", "fa031f2a")]),
    "libandroid_runtime": ("7b64f17d321f9f7e968a199e482e6f7452e88e12db2e51481f32d0bcc2711e82",
                           [(0x1C5A20, "e0031f2a", "20008052")]),
    "libmeminfo": ("336257415f5caea904eadf8bac8ef1e0d0e07ec498ac523163f18de893cd5284",
                   [(0x15148, "e0110094", "1f2003d5"), (0x15D04, "f10e0094", "1f2003d5")]),
}


def main():
    a = sys.argv[1:]
    if a[:1] == ["--list"]:
        print(json.dumps([f"{n}@{at:#x}" for n in a[1:] for at, _, _ in P[n][1]]))
        return
    if len(a) != 3 or a[0] not in P:
        sys.exit("usage: patch-bins.py init|netbpfload|libmeminfo|libandroid_runtime IN OUT | --list NAME...")
    what, src, dst = a
    d = bytearray(open(src, "rb").read())
    want, edits = P[what]
    h = hashlib.sha256(d).hexdigest()
    if h != want:
        sys.exit(f"patch-bins.py: {src}: sha256 {h}, not the {what} these patches are for ({want})")
    for at, old, new in edits:
        o, n = bytes.fromhex(old), bytes.fromhex(new)
        if len(o) != len(n) or bytes(d[at:at + len(o)]) != o:
            sys.exit(f"patch-bins.py: {what}: at {at:#x} expected {old}, found {d[at:at + len(o)].hex()}")
        d[at:at + len(n)] = n
    open(dst, "wb").write(d)
    print(f"{what}: {len(edits)} patches, sha256 {hashlib.sha256(d).hexdigest()}")


main()
