<!-- SPDX-License-Identifier: GPL-2.0-or-later -->
<!-- Copyright (C) 2026 Pooya Parsa <pooya@pi0.io> -->
# guest/

What runs inside unkernel: the base initramfs that the kernel bundle
(`unkernel.wasm`) boots, the distro images it mounts under an overlay root
(with their index `distros.json`), and the guest programs. The npm package
carries the bundle; the images are release assets that the SDK's
`fetchDistro()` and the CLI download (.agents/js.md). Behaviour and
invariants: `.agents/kernel/guest.md` (the images) and
`.agents/data-disk.md` (the overlay root on the data disk). `test/guest/`
is unrelated: kwemu's own test programs.

```sh
guest/build.sh base                  # vendor/build/initramfs/base.cpio (+ base-test.cpio)
guest/build.sh distro [NAME...]      # vendor/build/distro/NAME.{erofs,ext4,id}; default: all but by-name ones; then index
guest/build.sh index                 # vendor/build/distro/distros.json for the images there
guest/build.sh list                  # the distros and their versions
sudo env ZIG=$(command -v zig) guest/build.sh distro android   # vendor/build/android-17/android.erofs (by name only; Linux, root)
kernel/build.sh base                 # base, then the bundle vendor/build/bundle/unkernel.wasm
kernel/build.sh distro [NAME...]     # the same as guest/build.sh distro
```

## Layout

| Path | What |
| --- | --- |
| `build.sh` | the driver; it finds the distros as `distro/*/build.sh` |
| `lib/` | bash, sourced only: `env.sh` (paths, `cc_guest`; sources `kernel/tools/env.sh`), `stage.sh` (`distro_unpack`, `install_tree`, `install_common`, `install_user`, `install_readme`), `image.sh` (`distro_images`: the erofs and ext4 images) |
| `common/` | what every distro image has from a source of its own: `README` (the user's `/home/user/README`, rendered per distro by `install_readme`: `@KEY@` values, `@if DISTRO` ... `@end` blocks) |
| `tools/` | host tools: `mkcpio.py` (cpio archives), `mktree.py` (an image's tar stream and id), `erofs-utils.sh` (pinned mkfs.erofs, with `erofs-utils-patches/`), `erofs-trace.py` (the files a traced boot read), `chunk-trace.py` (the hot and app chunk sets of traced restores' read logs), `image-remap.py` (an image in that chunk order and its chunk map, `js/core/remap.ts`, with the SHA-256 of the image the guest sees), `distros-json.mjs` (the index), `vm-run.ts` (run a command in an image at build time); `pins.sh` (erofs-utils, lz4, zstd) |
| `src/` | the guest programs in the base's kw layer: `kwtty`, `kw9p`, `kwvsock`, `kwshm`, `kwwasi`, `kwcmd`, `kwhotplug`, linked as one program with `kwbox.c` (`/usr/bin/kwbox`: `kwbox TOOL ARGS`); `glimmer`, which every distro image gets (`install_common`, `lib/stage.sh`); `src/test/`: `kwtest`, `kwbench`, `abitest` (base-test.cpio) |
| `base/` | `build.sh`, `pins.sh` (static busybox), `initramfs/` (the cpio root: `/init`, the base shell), `rootfs/` (the kw layer, `/kw/layer`: on top of every distro's root; `build.sh` adds guest Vulkan's ICD to it from `vk/icd/build.sh`: `/usr/lib/kw/libvulkan_kw.so` and `/usr/share/vulkan/icd.d/kw_icd.json`) |
| `distro/NAME/` | `build.sh`, `pins.sh`, `rootfs/` (files added to the image); Debian: `tools/` (apt-lz4); `by-name`: built only when named (android) |
| `distro/android/` | the LineageOS image (below): `release.sh` (the release it builds: `pins.sh`, then `versions/R/version.sh`, then `families/F/family.sh`), `families/lineage/` (the family's trim list, steps and `rootfs/`), `families/redroid/` (an empty slot), `versions/17/` (`version.sh`: the image pins, the data folder name, the SDK, the trim deltas, the APEX lines, the patch targets; `apk-edits`: the APKs it changes and signs again; `restore-files`, `warm-files`), `kw-init.c` (its PID 1), `tools/`: `super.py` (a qcow2 disk's logical partitions), `apex.py` (APEX payloads), `trim.py` (what names a left-out package), `patch-bins.py`, `apk.py` (APK edits, APK Signature Scheme v2/v3 with openssl), `arsc.py` (resources.arsc edits), `tree-id.py` (the image id), `wallpaper.py` (the looks' wallpapers), `rro.py` (an overlay from `overlays/`); `overlays/` (DeskClock's), `src/` (the wallpaper setter of `rootfs/usr/lib/kw-android/kw-wallpaper.dex`) |

`distros.json` (written by `guest/build.sh distro` and `index`, and
refreshed by `kernel/build.sh base`, `kernel`, `smp`, `lower` and
`datadisk`) indexes the images of the output directory for the base bundle
(the one of `KW_BASE_OUT`, else `vendor/build/bundle/unkernel.wasm`); a
release publishes it with the images and the bundle:

```json
{ "abi": 4, "base": "base-<hash>",
  "distros": [{ "name": "alpine", "file": "alpine.erofs", "size": 4317184, "sha256": "<hex>", "image": "alpine-3.24.4-<hash>" }] }
```

One entry per distro: `NAME.erofs`, or `NAME.ext4` without one; Alpine
first, then by name. `abi` is the bundle's `KW_ABI_VERSION`, `base` its
base id (`/kw/layer/usr/lib/kw-base`), `image` the image id from `NAME.id`.

## Conventions

- `initramfs/`, `base/rootfs/` and `distro/*/rootfs/` are mirror trees:
  each file at its installed path and name. `install_tree` copies one
  into a staged root without the file's leading header (an optional `#!`
  line, then the comment block with the SPDX line, ended by an empty
  line; `#` or `//` comments), so images carry none; a file without
  comment syntax keeps its header in `NAME.license`, which is not
  installed. Mode: 755 with the x bit, else 644 (umask 022); anything else
  is set by the build script. No heredocs for image content.
- What unkernel adds to an image is named `kw-*` or lives under
  `/usr/lib/kw/`, so the kw layer never shadows a distro's file. The kw
  layer is RAM-resident: keep it small. Its scripts run the base's busybox
  (`#!/run/kw-lower/bin/busybox sh`), so they work on any distro, and only
  gain features: a distro image may meet a newer base, but an image from
  before kwbox (its init runs `/usr/bin/kwtty`) gets the base shell on a
  base with it, which says why (.agents/kernel/guest.md, Guest tools).
- Build scripts are `build.sh`, pins `pins.sh`; pins live next to their
  owner (`kernel/build.sh` keeps the kernel's and the toolchain's).
- Builds are reproducible: an identical rebuild gives byte-identical
  cpio archives and images, with the same ids.
- An erofs image starts with the distro header (`lib/image.sh`
  `distro_hint`), 128 or 136 bytes at offset 0, before the superblock at
  1024: `KWDISTRO`, version 1, header length, then u64 image size and u64
  `prefetch` (bytes from the start a boot reads; the image size: fetch it
  whole; 0: no hint), the distro name (32 bytes) and the image id (64),
  NUL-padded, little-endian, and in a 136-byte header u64 `background`
  (the end of the warm set; js/core/distro.ts). The SDK fetches
  `[0, prefetch)` ahead when it reads the image over HTTP, and
  `[prefetch, background)` once the guest first reads in it. The image is
  laid out so that a boot's reads are one piece at its front: all inodes
  and directories, then the data of the files a boot to the prompt and a
  first exec reads (found by booting an uncompressed image of the same
  tree as the page boots it, with kwshm and `kw.wayland=1`, `tools/vm-run.ts
  --trace`, the same set in every boot so far),
  then those of the distro's warm set (what the first commands after the
  prompt read, `KW_WARM_SCRIPT` in its build.sh: Debian's apt; the list
  `distro/NAME/warm-files`), both without fragments, then the rest
  (`lib/image.sh`, the patched mkfs.erofs's `--sort=tar --nofrag-first
  --MZ-front`). An image of at most `KW_PREFETCH_WHOLE_MAX` bytes (16 MiB)
  is fetched whole; for a larger one `prefetch` is what a boot of the
  final image reads of that piece, rounded up to 1 MiB, and `background`
  the end of the warm set's data, rounded up to 1 MiB. Both need the base
  bundle and node, like Debian's apt cache; without them the image is not
  ordered, and a larger one gets `prefetch` 0.

## Environment

`KW_BUILD` (output root, default `vendor/build`), `KW_BASE_OUT` (the
base's cpio files and, with `kernel/build.sh base`, `unkernel.wasm`; not
copied to `web/kernel/`), `KW_DISTRO_OUT` (images and staging trees),
`KW_DISTRO_FORMATS` (`erofs ext4`), `KW_EROFS_COMPRESS`, `KW_EROFS_OPTS`,
`KW_EXT4_SLACK`, `KW_RELEASE=1` (base.cpio without the test programs),
`NAME_TARBALL=file` (another upstream tarball), `KW_DEBIAN_APT_CACHE=0`,
`KW_DISTRO_HINT=0` (no distro header, no boot layout), `KW_DISTRO_TRACE=1`
(boot the image here and record `distro/NAME/boot-files` again: what a
boot reads, laid out first in the erofs image; and `warm-files`, where the
distro has a warm set), `KW_PREFETCH_WHOLE_MAX`; for android
`ANDROID_RELEASE`, `KW_ANDROID_INPUTS`, `KW_ANDROID_KEY`, `KW_ANDROID_KEY_PASS`,
`KW_ANDROID_OUT`, `KW_ANDROID_TRIM`, `KW_ANDROID_APEX_KEEP`, `KW_ANDROID_PREOPT`, `KW_ANDROID_KEEP`, `KW_ANDROID_TRACE` and `JOBS` (below).
A build beside the main outputs:

```sh
KW_BASE_OUT=/tmp/b kernel/build.sh base
KW_BASE_OUT=/tmp/b KW_DISTRO_OUT=/tmp/d guest/build.sh distro
node js/cli.ts --kernel /tmp/b/unkernel.wasm --distro /tmp/d/alpine.erofs
UNKERNEL_TEST_BASE_KERNEL=/tmp/b/unkernel.wasm UNKERNEL_TEST_DISTRO_DIR=/tmp/d pnpm test:distro
UNKERNEL_TEST_KERNEL=/tmp/b/unkernel.wasm UNKERNEL_TEST_DISTRO_DIR=/tmp/d pnpm test:api
```

## The android image

`distro/android/` builds a release, `ANDROID_RELEASE` (default 17):
LineageOS 24.0 (Android 17), the 2026-11-29 build
for QEMU's arm64 virt machine of github.com/jqssun/android-lineage-qemu
(pinned in `versions/17/version.sh`: its UTM zip, 1.1 GB; and in `pins.sh`
the seven preinstalled apps from F-Droid, which every release shares), as
one erofs root that the base mounts like any image. `release.sh` puts a
release together from the common core (`build.sh`, `pins.sh`, `rootfs/`,
`tools/`), its family's part (`families/lineage/family.sh`: the trim list
`FAMILY_TRIM` and the LineageOS steps; `families/lineage/rootfs/`) and its
version's (`versions/R/`); `bash guest/distro/android/release.sh --print`
lists what it takes.
It boots only on the kernel's android variant and in the android page, so
it is built only by name (the file `by-name`: not by `guest/build.sh
distro` alone, `kernel/build.sh all` or a release) and goes to its own
folder, `$KW_BUILD/android-<release>/` (`KW_ANDROID_OUT`), where no `distros.json`,
main page or web build looks: `android.erofs`, `android.erofs.sha256`,
`android.id` and `image.json` (the id, sizes, inputs, what the build
changed, the signing certificate's SHA-256). It needs Linux and root (loop
mounts of the input's partitions, SELinux labels), a host kernel that
mounts erofs (the APEX payloads), a `KW_BUILD` on a file system with
extended attributes, zig, Python 3.8 or newer, GNU tar, openssl, and curl
for the fetch:

```sh
sudo env ZIG=$(command -v zig) guest/build.sh distro android                  # fetches the inputs into vendor/downloads
sudo env ZIG=... KW_ANDROID_INPUTS=DIR guest/build.sh distro android          # the inputs (pins.sh's and version.sh's names) from DIR, never fetched
read -rs KW_ANDROID_KEY_PASS; export KW_ANDROID_KEY_PASS                      # a release key's password, on no command line
sudo --preserve-env=KW_ANDROID_KEY_PASS env ZIG=... KW_ANDROID_KEY=release.p12 guest/build.sh distro android
```

The fetch takes each app from F-Droid's repo, then from its archive (where
F-Droid moves an app's older versions), and keeps the files, owned by the
user who ran sudo; the pinned SHA-256 decides either way, and a download
that fails says so apart from a file that is not the pinned one.

A missing input or one whose size or SHA-256 differs stops the build
before any other step, with its URL and pinned SHA-256. The build changes
some APKs (`apk-edits`: overlays without values that name left-out apps,
WebView without its 32-bit libraries, Fennec with its dex stored, the
first boot's palette from the wallpaper), adds one (`overlays/`) and
signs them with `KW_ANDROID_KEY` (PKCS#12, an RSA key,
`KW_ANDROID_KEY_PASS` its password); without it, with a local test key
that it makes once, `$KW_BUILD/android-test-key.p12`, and says so. A
release passes the maintainer's key; no key is in the tree. The image id
is `android-<version>-<16 hex digits>` of the root's contents
(`tools/tree-id.py`: paths, modes, owners, xattrs, contents), so two
builds with the same inputs and key give the same bytes and id; another
key gives another id. `KW_ANDROID_TRIM` replaces the list of left-out
paths (for a bisect), `KW_ANDROID_APEX_KEEP` the lines of the APEXes the
build cuts down (`ANDROID_APEX_KEEP` in `version.sh`: an APEX, then patterns of
the payload paths it keeps; for a bisect, and virt.apex's line must stay, since
its lz4 payload does not mount), `KW_ANDROID_PREOPT=DIR` copies every file under DIR into
the root at the same path (the apps' compiled code a first boot of the image
wrote to `/data/dalvik-cache`, as `<app>/oat/arm64/<app>.odex` and `.vdex`, so
that a first boot compiles nothing into the data disk; a path the root has
already stops the build), `KW_ANDROID_KEEP=1` keeps `work/` (the stage, the tar),
`JOBS` sets mkfs.erofs's workers, `KW_EROFS_COMPRESS` and `KW_EROFS_OPTS`
its compression (default `zstd,level=22` and `-C131072 -Efragments`).

The files a restore of the phone reads are laid out first, so that the
android page can fetch the front of the image once before it starts, as
`lib/image.sh` does for a boot set. `distro/android/versions/R/restore-files` names
them and `versions/R/warm-files` the files read soon after, in the
format of `boot-files` and `warm-files` in the other distros: one path of
the image per line, relative with no leading slash, empty lines and `#` comment
lines allowed, in the order they are first read; a path that is not a file
with data in the image is skipped with a message. Both are empty until a
recording fills them: the image then has the layout `mkfs.erofs` gives
and a distro header of prefetch 0 and background 0 (`js/core/distro.ts`).
With files listed, `distro_erofs` puts all inodes and directories first, then
the restore set's data, then the warm set's, and the header's `prefetch` is the
end of the restore set's data (and `background` the warm set's), each rounded
up to 1 MiB. `KW_ANDROID_TRACE=1` also writes `android-trace.erofs`, the same
tree uncompressed and with no inline data, for `tools/erofs-trace.py`.

The image has two looks that follow Android's night mode (quick settings'
dark theme, or `cmd uimode night yes|no` through the exec path):
`rootfs/usr/lib/kw-android/look.sh` sets the wallpaper, the colour style
(from the wallpaper's colours), themed or coloured icons and the icon
shape whenever the mode changes. Light: a pastel gradient
(`tools/wallpaper.py dawn`), Tonal spot, coloured icons, squircle. Dark:
AOSP's default wallpaper cropped to its dark half (made at build time from
the image's framework-res), Expressive, themed icons, circle, Lineage's
black theme. Android 16 and 15 draw their own pair by the same code
instead (their `version.sh`'s `ANDROID_WALL_LIGHT` and `ANDROID_WALL_DARK`,
palettes of `tools/wallpaper.py`): 16's is teal, 15's ember. A fresh data
disk starts in the look that
`androidboot.kw_look` names on the kernel command line (light, else
dark; the android page passes the visitor's): the default
wallpaper (`ro.config.wallpaper`) is that look's, and provision.sh's
`look.sh first`, from post-fs-data on, sets its colour style, night mode
and black theme before SystemUI starts and its icons once the user is
unlocked. The looks' state is root's, in `/data/local/tmp/kw` (0700). The
wallpaper is set through the wallpaper service from uid 1000 by
`kw-wallpaper.dex` (`src/KwWallpaper.java`): the build host may have no
JDK, so the dex is in the tree, with the commands that rebuild it byte for
byte in the source, and the build checks its SHA-256. DeskClock's overlay
(`overlays/deskclock.xml`, compiled by `tools/rro.py` without aapt2) gives
its widget's time a dark tone on light wallpapers; on the lock screen,
look.sh gives SystemUI's clock a seed colour in the light look and
restarts a SystemUI that started in the other look while the lock screen
is on (the date takes its colour once, when SystemUI starts); a switch
logs `kwlook: LOOK set in N s` once that restart is done too.

It boots only on the kernel's android variant (.agents/kernel/config.md,
The android variant), and the android page also needs the GL renderer
(`gl/wasm/build.sh`; .agents/gl.md). After the main build (`./setup.sh`),
with each output at the path the test and the page read by default:

```sh
for s in kernel smp datadisk base; do KW_BUILD=vendor/build-android KW_EXTRA_CONFIG=android.config kernel/build.sh $s; done
sudo env ZIG=$(command -v zig) guest/build.sh distro android
node --test --test-name-pattern=LineageOS test/distro.test.ts   # test:distro's android row: a boot to sys.boot_completed in Node
gl/wasm/build.sh
pnpm install
pnpm -C web dev --host 127.0.0.1                                 # then http://127.0.0.1:8080/android.html (.agents/web.md, The android page)
```

`--host 127.0.0.1` keeps the dev server on this computer (`pnpm dev`
listens on all interfaces), as it serves the image: 892 MB of other
people's binaries (below).

A published `android.erofs` carries other people's work under their
licences: LineageOS (Apache-2.0, with GPL and other parts; the image's
`/system/etc/NOTICE.xml.gz` and the like list them), six F-Droid apps
under GPL-3.0 or later, and Fennec under MPL-2.0, repackaged (its dex
stored, signed again). Whoever publishes the image passes those licences
on, with where the sources are (`pins.sh`).

Known limits:

- Fennec is signed again (its dex stored, so that ART reads it in place
  and keeps no copy of it in `/data`), so F-Droid cannot update it: a
  newer Fennec needs a new pin and a new image.
- ART verifies Fennec's dex on every fresh data disk (its first-boot
  dexopt, filter verify): 14.2 s of dex2oat (16.2 s of CPU) within the
  boot's dexopt, before the activity manager is ready, in a Node boot on
  4 CPUs (2026-12-03). A restore does not: its data disk holds the vdex.
  Preopting it at build time would need a dex2oat that matches the
  image's ART and boot class path.
- netd's quota2 match has no source in Linux 7.3, so its data alerts and
  limits fail (.agents/kernel/config.md, The android variant).
- SELinux is permissive, and the log has denials that stop nothing, for
  example the recipe's scripts writing their lines to `/dev/kmsg` from
  the shell domain, kwbox tty's socket and capability checks, and
  overlayfs checking the lower erofs with kw-init's credentials (from
  before the policy was loaded). `ro.kw.first_look`, which
  `zz-kw-android.rc` sets at early-init for the first look's wallpaper,
  has no `property_contexts` entry and takes the default context, which
  the permissive policy allows; an enforcing build needs a check.
- An app the fetch finds in neither F-Droid's repo nor its archive
  fails, naming both URLs (the pins refuse any other
  file) and `pins.sh` needs its new URL.
- The page's own limits, the browser's memory and a redraw of the home
  screen just after a fresh boot's, are in .agents/web.md, The android
  page.

## Adding a distro

1. `distro/NAME/pins.sh`: `NAME_VERSION`, `NAME_URL`, `NAME_SHA256`,
   `NAME_TARBALL_NAME` (NAME upper-case), the upstream root file system
   tarball for arm64 (`[a-z0-9]+` for the name).
2. `distro/NAME/build.sh` (executable): source `lib/env.sh`, `lib/stage.sh`,
   `lib/image.sh` and the pins; `distro_unpack NAME VAR` (the tree in
   `$stage`, `/usr/lib/kw-distro` written); `install_tree
   "$guest/distro/NAME/rootfs" "$stage"`; end with `distro_images NAME
   "$stage" "$NAME_TARBALL" "NAME-$NAME_VERSION"`, which writes
   `/usr/lib/kw-image` and prints the image id last. It gets `KW_DISTRO`
   and `KW_DISTRO_DIR` from the driver.
3. `distro/NAME/rootfs/`: at least an executable `/sbin/init` (or what it
   links to), or `/usr/local/sbin/kw-init`, which the base execs first
   (where a package manager may replace `/sbin/init`: Debian). When the
   root's `/bin/sh` cannot run under `chroot`, the base's root check runs
   `kw-init --check` there instead: a kw-init that answers it exits 0 at
   once (Android's), and any kw-init must exit without starting anything
   when it is not PID 1 (Debian's tests `$$`). The base has mounted `/dev`, `/proc`, `/sys`, `/run`, `/tmp`
   and `/data`; init runs `/usr/lib/kw/rc`, `/usr/lib/kw/welcome` and
   `/usr/lib/kw/net`, keeps `/usr/bin/kwbox tty login` on hvc0 (the console's
   shell, as the image's user) and `/usr/bin/kwbox tty serve` running, and at
   poweroff stops every process and runs `/usr/lib/kw/shutdown` before
   reboot(2) (Debian's `kw-init` is a small example; `poweroff` must work
   for the user, through `sudo -n`). The build gives the image sudo (or a
   `sudo` command) without a password for the user, `install_user` (the
   account, in the distro's audio, video and input groups) and
   `install_readme` (its values for `guest/common/README`), passes
   `"${user_owner[@]}"` to `distro_images`, and makes the distro's
   interactive non-login shells source `/usr/lib/kw/shrc`. The image must
   not carry the kw layer's files.
4. `guest/build.sh distro NAME`, then boot it with `node js/cli.ts --distro
   NAME`; `test/distro.test.ts` lists the distros it runs. A distro whose
   image is not for every page and every build gets a file `by-name` and
   writes its image to a folder of its own (android). Once a release
   carries it (distros.json lists every image built), `fetchDistro("NAME")`
   and `npx unkernel --distro NAME` find it.
