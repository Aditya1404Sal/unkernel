#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-2.0-or-later
# Copyright (C) 2026 Secbone
"""Build a WebView update for a locally built Android 15 phone.

WebView 140's renderer rejects memfd_create(MFD_CLOEXEC | MFD_NOEXEC_SEAL)
under seccomp. Android 15 uses those flags with sys.use_memfd=true, which
the guest needs because it has no ashmem device. Use the arm64 WebView 158
from the built Android 17 image, signed with the local Android 15 build key.
The two inputs are product/app/webview/webview.apk from the respective
images (fsck.erofs --path=/product/app/webview/webview.apk --extract=OUT IMAGE).
Install the result as an APK update on the 15 phone; it has no launcher.
"""
import argparse
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent))
import apk


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('webview15', type=Path)
    parser.add_argument('webview17', type=Path)
    parser.add_argument('key', help='the Android 15 build key (normally android-test-key.p12)')
    parser.add_argument('output', type=Path)
    args = parser.parse_args()
    _, cert, _ = apk.verify(args.webview15.read_bytes())
    signer = apk.Signer(args.key)
    if apk.sha(signer.cert) != cert:
        parser.error('the key does not match the Android 15 WebView certificate')

    source = args.webview17.read_bytes()
    apk.verify(source)
    unsigned, _ = apk.edit(source, [])
    # Unlike versions/17/apk-edits, this digest includes the page padding
    # added by sign(). It is independent of the Android 17 build key.
    if apk.sha(unsigned) != 'b14d3081c9214b661cb9e6e5e4eff875d3f1afc25b47a4389de45b7a540a7e7c':
        parser.error('expected the built Android 17 WebView 158.0.8127.92')
    result = apk.sign(unsigned, [apk.V3], signer)
    if apk.verify(result)[1] != cert:
        parser.error('unexpected update certificate')
    with args.output.open('xb') as out:
        out.write(result)
    print(f'{args.output}: {len(result)} B, sha256 {apk.sha(result)}')


if __name__ == '__main__':
    main()
