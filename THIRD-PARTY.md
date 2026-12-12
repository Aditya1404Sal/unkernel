<!-- SPDX-License-Identifier: GPL-2.0-or-later -->
<!-- Copyright (C) 2026 Pooya Parsa <pooya@pi0.io> -->

# Third-party software

What unkernel's build outputs carry that is not unkernel's own, under which
license, and the notices those licenses ask to travel with it. The outputs
are the npm package [`unkernel`](https://www.npmjs.com/package/unkernel),
the GitHub release's assets and the page. unkernel's own code is
GPL-2.0-or-later ([LICENSE](LICENSE)), its SDK and page MIT
([LICENSE-MIT](LICENSE-MIT)); the source of everything below, and how it is
built, is at <https://github.com/pithings/unkernel>, unless a section below
says otherwise.

## The kernel bundle (`unkernel.wasm`)

- **Linux** 7.3, GPL-2.0 ([LICENSE](LICENSE) has the text). The source is
  the stable tag from kernel.org plus [kernel/patches/linux](kernel/patches/linux),
  whose `arch/wasm` grew from [linux-wasm](https://github.com/joelseverin/linux-wasm)
  by Joel Severin.
- **BusyBox** 1.37.0, GPL-2.0: Alpine Linux's `busybox-static` package
  (pinned in [guest/base/pins.sh](guest/base/pins.sh)), in the base
  initramfs. Its source is at <https://busybox.net> and in Alpine's
  [aports](https://gitlab.alpinelinux.org/alpine/aports/-/tree/master/main/busybox).

## The guest GL renderer (`virgl.mjs`, `virgl.wasm`)

[virglrenderer](https://gitlab.freedesktop.org/virgl/virglrenderer) 1.3.0
with [gl/patches/virglrenderer](gl/patches/virglrenderer), compiled to wasm
by [Emscripten](https://emscripten.org/) 6.0.13 with unkernel's glue
([gl/wasm](gl/wasm), GPL-2.0-or-later). The module as a whole is
distributed under GPL-2.0-or-later; the parts below keep their own licenses.

- **virglrenderer**, MIT, much of it derived from
  [Mesa](https://mesa3d.org/): Copyright Red Hat, Inc., VMware, Inc.,
  Collabora Ltd., Intel Corporation, Google LLC and the other virglrenderer
  and Mesa authors.
- **Emscripten**'s runtime (the JavaScript glue and its WebGL bindings),
  MIT: Copyright (c) 2010-2014 Emscripten authors.
- **musl** (Emscripten's libc), MIT: Copyright © 2005-2020 Rich Felker,
  et al.
- **compiler-rt** (Emscripten's runtime library), Apache-2.0 WITH
  LLVM-exception: Copyright the LLVM Project contributors.

Each MIT part above is under this notice:

```
Permission is hereby granted, free of charge, to any person obtaining a
copy of this software and associated documentation files (the "Software"),
to deal in the Software without restriction, including without limitation
the rights to use, copy, modify, merge, publish, distribute, sublicense,
and/or sell copies of the Software, and to permit persons to whom the
Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included
in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS
OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT.  IN NO EVENT SHALL
THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR
OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE,
ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR
OTHER DEALINGS IN THE SOFTWARE.
```

virglrenderer's scatter/gather routines (`src/vrend/iov.c`) are under this one:

```
Copyright (C) 2002 Michael Ringgaard. All rights reserved.

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions
are met:

1. Redistributions of source code must retain the above copyright
   notice, this list of conditions and the following disclaimer.
2. Redistributions in binary form must reproduce the above copyright
   notice, this list of conditions and the following disclaimer in the
   documentation and/or other materials provided with the distribution.
3. Neither the name of the project nor the names of its contributors
   may be used to endorse or promote products derived from this software
   without specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND
ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE
IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE
ARE DISCLAIMED.  IN NO EVENT SHALL THE COPYRIGHT OWNER OR CONTRIBUTORS BE LIABLE
FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL
DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS
OR SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION)
HOWEVER CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT
LIABILITY, OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY
OUT OF THE USE OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF
SUCH DAMAGE.
```

## The guest Vulkan translator (`kwvk-naga.wasm`)

unkernel's SPIR-V to WGSL translator ([vk/naga](vk/naga),
GPL-2.0-or-later) compiled to wasm with the Rust crates locked in
[vk/naga/Cargo.lock](vk/naga/Cargo.lock), which keep their own licenses;
where a crate offers a choice, it is used under MIT.

- **naga** (the gfx-rs/wgpu shader translator), MIT OR Apache-2.0:
  Copyright (c) The gfx-rs developers.
- Its dependencies in the wasm (`cargo tree --target
  wasm32-unknown-unknown -e normal`), MIT OR Apache-2.0 unless noted:
  arrayvec, bit-set, bit-vec, bitflags, cfg-if, equivalent, fixedbitset,
  half, hashbrown, indexmap, log, num-traits, once_cell, petgraph,
  rustc-hash, thiserror, unicode-width; zerocopy, BSD-2-Clause OR
  Apache-2.0 OR MIT; libm, MIT; foldhash, Zlib; spirv (Copyright (c) The
  Khronos Group Inc. and the gfx-rs developers) and codespan-reporting,
  Apache-2.0 only (its text: <https://www.apache.org/licenses/LICENSE-2.0>).
  The proc-macro crates (proc-macro2, quote, syn, thiserror-impl,
  zerocopy-derive, unicode-ident) run only at build time.

The guest's Vulkan ICD (`libvulkan_kw.so`, in the kernel bundle's base) is
unkernel's own ([vk/icd](vk/icd), GPL-2.0-or-later), built against the
Khronos Vulkan headers (Apache-2.0 OR MIT). It speaks wland's
`wland_external_buffer_manager_v1` from an interface description written
out by hand after wland's `protocol/wland-external-buffer-v1.xml`
(MPL-2.0; [wland](https://github.com/pithings/wland)).

## The Android image (wasmdroid.dev)

wasmdroid.dev's Android image is LineageOS 24.0 (Android 17), from
[jqssun's build of 2026-11-29](https://github.com/jqssun/android-lineage-qemu/releases/tag/v2026.11.29)
for QEMU's arm64 virt machine, changed by the image recipe in wasmdroid's
fork of unkernel,
[guest/distro/android at commit 814c65a](https://github.com/Aditya1404Sal/unkernel/tree/814c65ae45b6b909dbc0ce9c1d13de90d95155f7/guest/distro/android):
`pins.sh` names every input with its SHA-256, and `build.sh`, `apk-edits`
and `tools/` make every change. The files the recipe adds are wasmdroid's
own (GPL-2.0-or-later), and the recipe is their source. Everything else
keeps its own license; the image carries Android's license notices in
`NOTICE.xml.gz` under `/system/etc`, `/system_ext/etc`, `/product/etc`,
`/vendor/etc` and `/odm/etc`, and each APEX's in its
`assets/NOTICE.html.gz`. Those notices are not complete. For example, they
give LineageOS's own programs such as bash a BSD notice, and they leave
out ntfs-3g and the WebView. The list below comes from the notices and
from the image's files.

wasmdroid.dev's kernel bundle (`/<release>/_android/unkernel.wasm`) is
built from the same fork, at commit
[`895a31e`](https://github.com/Aditya1404Sal/unkernel/tree/895a31e1f3a55e2f12c3e4b82cb95e007ea63ab5):
its `kernel/` folder and
[`kernel/patches/linux`](https://github.com/Aditya1404Sal/unkernel/tree/895a31e1f3a55e2f12c3e4b82cb95e007ea63ab5/kernel/patches/linux),
not from pithings/unkernel's.

Its GPL and LGPL parts include:

- From LineageOS: bash, nano and rsync (GPL-3.0); htop, iproute2 (`ip`),
  iptables, GPT fdisk (`sgdisk`), e2fsprogs' programs (such as `e2fsck`),
  f2fs-tools (such as `fsck.f2fs`), exfatprogs, dnsmasq, erofs-utils,
  ethtool, the BPF programs in `/system/etc/bpf`, ntfs-3g (its programs
  and `libntfs-3g`) and the Linux kernel modules (`zram.ko`,
  `zsmalloc.ko`) (GPL-2.0); elfutils' libelf (GPL-2.0-or-later or
  LGPL-3.0-or-later, in `libbpf` and `bpftool`); libnl, libsepol (in
  `secilc`), libexif, libfuse (in MediaProvider), fec (`libfec_rs`),
  alsa-lib (`libasound` and `/vendor/etc/alsa`) and ethtool's libmnl
  (LGPL-2.1); e2fsprogs' `libext2fs` and `libe2p`, and ntfs-3g's
  `libfuse-lite` (LGPL-2.0); OpenJDK's class library and debugger agent
  and ART's `libopenjdkjvm`, `libopenjdkjvmti` and `libdt_fd_forward`
  (GPL-2.0 with the Classpath exception); Vim (Vim license); Eigen
  (MPL-2.0); and the Armenian, Hungarian, Latvian, Russian and Swedish
  hyphenation patterns (LGPL-2.1, MPL).
- In Fennec F-Droid: `libmozavcodec.so` and `libmozavutil.so` (FFmpeg) and
  `liblgpllibs.so` (LGPL).
- In LineageOS's Android System WebView (`/product/app/webview`, Chromium
  158.0.8127.92): FFmpeg (LGPL-2.1) and Blink's LGPL files (LGPL-2.0,
  LGPL-2.1), built into `libwebviewchromium.so`.
- The F-Droid apps Calculator, Notes and File Manager (Fossify), Etar and
  Aurora Store (GPL-3.0-or-later), as F-Droid built and signed them.

Where their exact source is:

- LineageOS: its source on branch `lineage-24.0` as it stood when jqssun's
  build synced it, on 2026-11-29 at about 03:33 UTC: the repositories in
  [LineageOS's manifest at commit 913c6baa](https://github.com/LineageOS/android/tree/913c6baa35ffa32be9ae33368cac69dbec6ead4b)
  and those the
  [`virtio_arm64only` device](https://github.com/LineageOS/android_device_virt_virtio_arm64only/tree/344b4b79d91f9a22aeb3bd03bfdcd6eb1c96f86f)
  adds through its `lineage.dependencies`, among them the kernel the
  modules are built from,
  [android_kernel_virt_virtio](https://github.com/LineageOS/android_kernel_virt_virtio/tree/604b22fb250fa279c516eb3329bb74d191e5a14e).
  The manifest takes iproute2, iptables, libnl, f2fs-tools, dnsmasq,
  erofs-utils, elfutils, ethtool, libfuse, libexif, fec, system/bpfprogs,
  the hyphenation patterns, Eigen, libcore and oj-libjdwp from AOSP at its
  tag `android-17.0.0_r1`, not from a LineageOS branch. alsa-lib comes,
  like the kernel, through the device's `lineage.dependencies` (from
  hardware/mainline/common).
- The WebView: LineageOS ships it prebuilt, built from Chromium's release
  tag `158.0.8127.92` with
  [LineageOS's patches at commit 15818b5d](https://github.com/LineageOS/android_external_chromium-webview_patches/tree/15818b5da0a9914a33dbe6e24a8a5ebb3c11686c);
  Chromium's source is
  [its release tarball of that tag](https://commondatastorage.googleapis.com/chromium-browser-official/chromium-158.0.8127.92-lite.tar.xz)
  with the `android_webview` folder from chromium.googlesource.com/chromium/src
  at the tag.
- jqssun's changes to it: `build.sh` and `patches/` at the tag
  [v2026.11.29](https://github.com/jqssun/android-lineage-qemu/tree/v2026.11.29).
- The F-Droid apps: F-Droid's source tarball of each version,
  [Calculator](https://f-droid.org/repo/org.fossify.math_10_src.tar.gz),
  [Notes](https://f-droid.org/repo/org.fossify.notes_13_src.tar.gz),
  [File Manager](https://f-droid.org/repo/org.fossify.filemanager_16_src.tar.gz),
  [Etar](https://f-droid.org/repo/ws.xsoh.etar_57_src.tar.gz) and
  [Aurora Store](https://f-droid.org/repo/com.aurora.store_77_src.tar.gz);
  when F-Droid moves a version to its archive, the same file is under
  <https://f-droid.org/archive/>.
- Fennec F-Droid: below.

The list of sources we keep, below, gives the exact revision of each.

**Written offer.** For each Android image wasmdroid.dev serves, and for
three years from the day the site last serves that image, anyone may
write to [contact@wasmdroid.dev](mailto:contact@wasmdroid.dev) and ask
for the source in the list of sources we keep, below: the parts and
repositories it names, at the revisions it gives. Name the day you used
the site, or the release if you know it. We send that source, or a link
to download it, at no charge. For the rest of the LineageOS tree,
[LineageOS's public manifest at commit 913c6baa](https://github.com/LineageOS/android/tree/913c6baa35ffa32be9ae33368cac69dbec6ead4b)
names every repository, with its LineageOS branch or AOSP tag. The kernel
bundle is not part of this offer: its source is the fork's, as above.

### The list of sources we keep

Each part's source as the image was built from it, kept as downloaded on
2026-12-12. LineageOS's repositories are at the last commit on branch
`lineage-24.0` before the build's sync began (2026-11-29, 03:33 UTC);
the WebView's patches are at the last commit on their branch `main`
before then; Chromium's are at its release tag; AOSP's are at the manifest's tag; F-Droid's are its source tarball of
each version.

| Part | Licence | Repository | Revision |
|---|---|---|---|
| bash | GPL-3.0 | github.com/LineageOS/android_external_bash | 1094f161361a |
| rsync | GPL-3.0 | github.com/LineageOS/android_external_rsync | 6a2e628ca95b |
| nano | GPL-3.0 | github.com/LineageOS/android_external_nano | b83fc23d564c |
| htop | GPL-2.0 | github.com/LineageOS/android_external_htop | ff411eb6f0b7 |
| ntfs-3g: its programs and `libntfs-3g`; `libfuse-lite` | GPL-2.0-or-later; LGPL-2.0 | github.com/LineageOS/android_external_ntfs-3g | e2415df40153 |
| e2fsprogs: its programs; `libext2fs`, `libe2p` | GPL-2.0; LGPL-2.0 | github.com/LineageOS/android_external_e2fsprogs | 347a1592a840 |
| GPT fdisk (`sgdisk`) | GPL-2.0 | github.com/LineageOS/android_external_gptfdisk | 1b4c18241174 |
| SELinux's libsepol (in `secilc`) | LGPL-2.1 | github.com/LineageOS/android_external_selinux | fbd5d3e731d3 |
| exfatprogs (`fsck.exfat`, `mkfs.exfat`) | GPL-2.0 | github.com/LineageOS/android_external_exfatprogs | 40f96999adcd |
| alsa-lib (`libasound`, the ALSA configuration in `/vendor/etc/alsa`) | LGPL-2.1 | github.com/LineageOS/android_external_alsa-lib | 533b21f75eb2 |
| Vim (`vim`) | Vim license | github.com/LineageOS/android_external_vim | f31199df8fca |
| ART's `libopenjdkjvm`, `libopenjdkjvmti` and `libdt_fd_forward` | GPL-2.0 with the Classpath exception | github.com/LineageOS/android_art | 747707d6ce1c |
| Linux 6.18.32, the kernel modules' source | GPL-2.0 | github.com/LineageOS/android_kernel_virt_virtio | 604b22fb250f |
| The modules' kernel config fragments | (build input) | github.com/LineageOS/android_kernel_mainline_configs | dc05b10df0b9 |
| The device, `virtio_arm64only` | (build input) | github.com/LineageOS/android_device_virt_virtio_arm64only | 344b4b79d91f |
| Its device config, `virtio_arm64` | (build input) | github.com/LineageOS/android_device_virt_virtio_arm64 | e333e1459d54 |
| Its device config, `virtio-common` | (build input) | github.com/LineageOS/android_device_virt_virtio-common | 9d5c9307434b |
| Its device config, `virt-common` | (build input) | github.com/LineageOS/android_device_virt_virt-common | 5da818292d9a |
| LineageOS's build rules (`vendor/lineage`) | Apache-2.0 | github.com/LineageOS/android_vendor_lineage | 94f46fd50cb2 |
| The manifest | (build input) | github.com/LineageOS/android | 913c6baa35ff |
| iproute2 (`ip`, `libiprouteutil`) | GPL-2.0 | AOSP platform/external/iproute2 | android-17.0.0_r1 (98d58311c223) |
| iptables | GPL-2.0 | AOSP platform/external/iptables | android-17.0.0_r1 (df1a07fd3d0c) |
| libnl | LGPL-2.1 | AOSP platform/external/libnl | android-17.0.0_r1 (2be7f4458cf7) |
| f2fs-tools | GPL-2.0 | AOSP platform/external/f2fs-tools | android-17.0.0_r1 (c64468cb6397) |
| dnsmasq | GPL-2.0 | AOSP platform/external/dnsmasq | android-17.0.0_r1 (37720d7ebe90) |
| erofs-utils (`mkfs.erofs`, `fsck.erofs`, `dump.erofs`) | GPL-2.0-or-later | AOSP platform/external/erofs-utils | android-17.0.0_r1 (abbde14092ad) |
| elfutils' libelf (in `libbpf` and `bpftool`) | GPL-2.0-or-later or LGPL-3.0-or-later | AOSP platform/external/elfutils | android-17.0.0_r1 (219c3a368b12) |
| ethtool, with its copy of libmnl | GPL-2.0; LGPL-2.1 | AOSP platform/external/ethtool | android-17.0.0_r1 (20cd76af5d2d) |
| libfuse (MediaProvider's `libfuse`) | LGPL-2.1 | AOSP platform/external/libfuse | android-17.0.0_r1 (47f83ca03e9c) |
| libexif | LGPL-2.1 | AOSP platform/external/libexif | android-17.0.0_r1 (e180c53a25cc) |
| fec (`libfec_rs`) | LGPL-2.1 | AOSP platform/external/fec | android-17.0.0_r1 (90857deb7973) |
| The BPF programs in `/system/etc/bpf` (`timeInState`, `dmabufIter`, `fuseMedia`, `kernelWakelockDuration`, `bpfLockContention`) | GPL-2.0 | AOSP platform/system/bpfprogs | android-17.0.0_r1 (60f086effe11) |
| Hyphenation patterns for Armenian, Hungarian, Latvian, Russian and Swedish | LGPL-2.1; MPL-2.0 | AOSP platform/external/hyphenation-patterns | android-17.0.0_r1 (487eaf7776fa) |
| Eigen (in `libblas` and `libheadtracking`) | MPL-2.0 | AOSP platform/external/eigen | android-17.0.0_r1 (711c7cdce03a) |
| OpenJDK's class library (`core-oj`, `libopenjdk`) | GPL-2.0 with the Classpath exception | AOSP platform/libcore | android-17.0.0_r1 (4ebfb391ee01) |
| OpenJDK's debugger agent (`libjdwp`, `libnpt`, `libdt_socket`) | GPL-2.0 with the Classpath exception | AOSP platform/external/oj-libjdwp | android-17.0.0_r1 (ab81637dadc3) |
| jqssun's changes (`build.sh`, `patches/`) | GPL-3.0 | github.com/jqssun/android-lineage-qemu | v2026.11.29 (3212f122b008) |
| Fossify Calculator | GPL-3.0-or-later | f-droid.org/repo, org.fossify.math | 1.4.0 (10) |
| Fossify Notes | GPL-3.0-or-later | f-droid.org/repo, org.fossify.notes | 1.7.0 (13) |
| Fossify File Manager | GPL-3.0-or-later | f-droid.org/repo, org.fossify.filemanager | 1.6.4 (16) |
| Etar | GPL-3.0-or-later | f-droid.org/repo, ws.xsoh.etar | 1.0.57 (57) |
| Aurora Store | GPL-3.0-or-later | f-droid.org/repo, com.aurora.store | 4.8.5 (77) |
| Fennec F-Droid's build recipe (fennecbuild) | MPL-2.0 | f-droid.org/repo, org.mozilla.fennec_fdroid | 160.0.1 (1600120) |
| Firefox: Fennec's `libmozavcodec` and `libmozavutil` (FFmpeg), `liblgpllibs`; the rest of Firefox | LGPL-2.1; LGPL; MPL-2.0 | github.com/mozilla-firefox/firefox | FIREFOX-ANDROID_160_0_1_RELEASE (58fed86b1b68) |
| Android System WebView 158.0.8127.92: LineageOS's build changes | (build input) | github.com/LineageOS/android_external_chromium-webview_patches | 15818b5da0a9 |
| Android System WebView: Chromium, with FFmpeg and Blink's LGPL files, and its `android_webview` folder | LGPL-2.1; LGPL-2.0; BSD-3-Clause | Chromium's source release and chromium.googlesource.com/chromium/src | 158.0.8127.92 (aa8057651dc3) |

### Fennec F-Droid

Fennec F-Droid 160.0.1 (MPL-2.0) is F-Droid's build with its APK changed
by the recipe's
[apk-edits](https://github.com/Aditya1404Sal/unkernel/blob/814c65ae45b6b909dbc0ce9c1d13de90d95155f7/guest/distro/android/apk-edits)
(`tools/apk.py`): its `classes*.dex` stored instead of compressed, its
`lib/` folder taken out (`build.sh` puts its 64-bit ARM libraries, byte for
byte, in the app's `lib/arm64` folder), F-Droid's v1 signature files left
out, and the APK signed again with wasmdroid's key. No file of its source
is changed: the dex files and the libraries are F-Droid's, byte for byte.
Its source is
[F-Droid's build recipe at the commit 160.0.1 was built from](https://gitlab.com/relan/fennecbuild/-/tree/5b374901e0fd5073ba73f94e30cdcb373b37f5ce),
with [Firefox's source at FIREFOX-ANDROID_160_0_1_RELEASE](https://github.com/mozilla-firefox/firefox/tree/FIREFOX-ANDROID_160_0_1_RELEASE)
and the other source libraries that
[F-Droid's build metadata](https://gitlab.com/fdroid/fdroiddata/-/blob/master/metadata/org.mozilla.fennec_fdroid.yml)
names for version code 1600120. F-Droid's source tarball of that version,
[org.mozilla.fennec_fdroid_1600120_src.tar.gz](https://f-droid.org/repo/org.mozilla.fennec_fdroid_1600120_src.tar.gz),
holds only that build recipe, not Firefox's source: Firefox's source, with
the LGPL parts above, is at the tag `FIREFOX-ANDROID_160_0_1_RELEASE`.

## The distro images

Alpine Linux and Debian images hold those distributions' packages, which
keep their own licenses (Debian's in `/usr/share/doc/*/copyright`). The
files unkernel adds are listed, with their license, in
`/usr/share/licenses/unkernel` in the guest. The Debian image also carries
`/usr/lib/kw/wlandr`, the relay of [wland](https://github.com/pithings/wland)
(MPL-2.0 AND MIT, source in that repository).

## The page's zstd decoder

The page decodes snapshot sets with the decoder of
[zstd](https://github.com/facebook/zstd) 1.5.7 (its `lib/common` and
`lib/decompress`, pinned in [zstd/pins.sh](zstd/pins.sh)), compiled to wasm
with unkernel's exports ([zstd/zsd.c](zstd/zsd.c), MIT) by
[zstd/build.sh](zstd/build.sh) and embedded in `js/core/zstd-wasm.ts`. zstd
is BSD-3-Clause OR GPL-2.0-only; it is used here under BSD-3-Clause:

```
BSD License

For Zstandard software

Copyright (c) Meta Platforms, Inc. and affiliates. All rights reserved.

Redistribution and use in source and binary forms, with or without modification,
are permitted provided that the following conditions are met:

 * Redistributions of source code must retain the above copyright notice, this
   list of conditions and the following disclaimer.

 * Redistributions in binary form must reproduce the above copyright notice,
   this list of conditions and the following disclaimer in the documentation
   and/or other materials provided with the distribution.

 * Neither the name Facebook, nor Meta, nor the names of its contributors may
   be used to endorse or promote products derived from this software without
   specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND
ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED
WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE FOR
ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES
(INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES;
LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON
ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT
(INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF THIS
SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
```

## The page

The page's build serves this file at `/licenses.md`, followed by every
package its JavaScript and CSS bundle, with the package's license text:
among them [wland](https://github.com/pithings/wland) (MPL-2.0 AND MIT;
source in that repository and its npm package),
[wterm](https://wterm.dev/) (Apache-2.0), React (MIT) and the Geist fonts
(SIL Open Font License 1.1). The wordmark is set in Jersey 10 by The Soft
Type Project Authors (SIL Open Font License 1.1), vendored unmodified in
web/src/assets/fonts; its license text is in the packages list below.
