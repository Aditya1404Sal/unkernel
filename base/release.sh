#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-2.0-or-later
# Copyright (C) 2026 Pooya Parsa <pooya@pi0.io>
# Builds the base bundle unkernel.wasm (the UP kernel, the base initramfs, the
# data disk template and the patch to the SMP kernel) with the kernels of the
# pinned kernel release (kernel.pin), so with no kernel build, tests it, and
# publishes it with the files a page loads as a GitHub release of its own (tag
# base-v<version>). The workflow .github/workflows/release.yml runs each step;
# so can a developer. --build needs Zig, Node, python3 and mke2fs (e2fsprogs),
# --test Node; neither needs clang, wasm-ld or npm packages.
#
#   base/release.sh --build [OUT]     build and pack into OUT (default
#                                     $build/base-release/out, made anew)
#   base/release.sh --test [OUT]      boot OUT's bundle to the base shell, UP
#                                     and on 2 CPUs, and the page's two files
#   base/release.sh --publish [OUT]   publish a packed OUT with gh
#   base/release.sh --check           whether kernel.pin is the newest kernel
#                                     release: exit 0; 1 if not, printing the
#                                     lines for that one; 2 if it cannot tell.
#                                     Needs gh
#   base/release.sh --pin TAG         pin the kernel release TAG: write its
#                                     lines into kernel.pin
#
# OUT gets:
#   unkernel.wasm       the base bundle (kernel/build.sh base), without the
#                       test programs (KW_RELEASE=1), always with the data
#                       disk template and the SMP patch
#   unkernel-up.wasm    for a page that loads them from a mirror: the bundle
#   unkernel-smp.wasm   without the patch, and the SMP bundle the patch makes
#   *.wasm.gz           each of the three gzipped (web/scripts/page-assets.ts
#                       makes these and the two above)
#   base.json           what a consumer pins: {"abi", "base", "linux",
#                       "kernel", "kernelSmp"} as in an SDK release's page.json
#                       (KW_ABI_VERSION, the base id, the Linux release and the
#                       page's two files, each with its .gz), and {"version",
#                       "commit", "banner", "kernel_release": {"tag",
#                       "up_sha256", "smp_sha256"}, "graphics": {"commit"},
#                       "files": [{"file", "size", "sha256"}]}: banner is the
#                       UP kernel's, kernel_release what kernel.pin names, and
#                       graphics the commit whose graphics/ the base's part of
#                       the graphics layer (the VA-API driver, kwbox's GL
#                       forwarder) is built from: this checkout's, not a
#                       graphics release's
#
# The build has a build root of its own, $build/base-release, and takes none
# of the caller's KW_*, KOUT* and KERNEL_* variables. The kernels must have
# this checkout's KW_ABI_VERSION: after a change to it a new kernel release has
# to be pinned first.
#
# The version is $BASE_VERSION, else <package.json's version>-<YYMMDD>-
# <commit> of HEAD (the commit's UTC date and short hash). --publish reads
# version and commit from OUT/base.json, checks every file against it, and
# makes the release base-v<version> at that commit: not marked latest (the
# latest release is sdk-release.yml's, which the SDK and the page download
# from), and refused when the tag has a release. $GH_REPO or the checkout's
# origin names the repository.
set -euo pipefail

. "$(cd "$(dirname "$0")/.." && pwd)/tools/env.sh"   # root, vendor, build, fetch_verified, release_version, write_pins
umask 022

die() { echo "base/release.sh: $*" >&2; exit 1; }
need() { local t; for t; do command -v "$t" >/dev/null || die "$t not found"; done; }
usage() { echo "usage: base/release.sh --build | --test | --publish [OUT] | --check | --pin TAG" >&2; exit 2; }

mode="${1:-}"
case "$mode" in --build | --test | --publish) ;; --check) [ $# = 1 ] || usage ;; --pin) [ $# = 2 ] || usage ;; *) usage ;; esac
[ $# -le 2 ] || usage
work="$build/base-release"
out="$(realpath -m "${2:-$work/out}")"

# Nothing of the caller's that changes what is built (see the top).
unset "${!KW_@}" "${!KOUT@}" "${!KERNEL_@}"
. "$root/base/kernel.pin"   # KERNEL_TAG, KERNEL_URL, KERNEL_*_SHA256

# pin_lines TAG: kernel.pin's lines for the kernel release TAG, from its
# kernel.json (retried: a release just published may not be served yet).
pin_lines() {
	local index
	index="$(curl -fsSL --retry 5 --retry-all-errors "${KERNEL_URL%/*}/$1/kernel.json")" || return 1
	jq -er --arg tag "$1" '
		def sum($f): [.files[] | select(.file == $f) | .sha256 | select(test("^[0-9a-f]{64}$"))] | if length == 1 then .[0] else error("no \($f)") end;
		if "kernel-v" + .version != $tag then error("version \(.version)") else . end |
		"KERNEL_TAG=\($tag)", "KERNEL_UP_SHA256=\(sum("vmlinux-up.wasm"))", "KERNEL_SMP_SHA256=\(sum("vmlinux-smp.wasm"))"' <<< "$index"
}

# check_packed: OUT has the files base.json describes; sets files to their names.
check_packed() {
	local f size sum
	[ -f "$out/base.json" ] || die "$out/base.json is missing: build first (base/release.sh --build $out)"
	files=()
	while IFS=$'\t' read -r f size sum; do
		[ -f "$out/$f" ] || die "$out/$f is missing (base.json names it)"
		[ "$(stat -c %s "$out/$f")" = "$size" ] && [ "$(sha256sum "$out/$f" | cut -d' ' -f1)" = "$sum" ] ||
			die "$out/$f is not the file base.json describes"
		files+=("$f")
	done < <(jq -r '.files[] | [.file, .size, .sha256] | @tsv' "$out/base.json")
	[ "${#files[@]}" -gt 0 ] || die "$out/base.json names no file"
}

# boot FILE CPUS: the base shell of OUT's FILE runs a few checks: the base is
# the one base.json names, without the test programs, on CPUS CPUs, and the
# data disk made from the bundle's template is mounted and takes a file.
boot() {
	local file="$1" cpus="$2" data="$work/test-data.img" got want
	echo "== the base shell of $file, $cpus CPU(s)"
	rm -f "$data"
	want="$(jq -r '"\(.base) \(.linux)"' "$out/base.json") $cpus"
	# shellcheck disable=SC2016 # the guest's shell expands it
	got="$(node "$root/js/cli.ts" --timeout 120 --kernel "$out/$file" --distro none --no-net --cpus "$cpus" --data "$data" --run '
		set -e
		grep -q " /data ext4 " /proc/mounts || { echo "no data disk on /data" >&2; exit 1; }
		echo ok > /data/release-test
		for p in kwtest abitest kwbench; do [ ! -e "/usr/bin/$p" ] || { echo "the base has $p" >&2; exit 1; }; done
		echo "$(cat /kw/layer/usr/lib/kw-base) $(uname -r) $(grep -c "^processor" /proc/cpuinfo)"' </dev/null)" ||
		die "$file, $cpus CPU(s): the test failed"
	rm -f "$data"
	[ "$got" = "$want" ] || die "$file, $cpus CPU(s): the guest says '$got', expected '$want'"
	echo "ok: $got"
}

case "$mode" in
--build)
	need jq sha256sum git node python3 curl
	commit="$(git -C "$root" rev-parse HEAD)"
	[ -n "${BASE_VERSION:-}" ] || BASE_VERSION="$(release_version "$commit")"
	[ -z "$(git -C "$root" status --porcelain --untracked-files=no)" ] || echo "base/release.sh: warning: the tree has uncommitted changes; base.json names $commit" >&2
	kernel="$vendor/downloads/$KERNEL_TAG"
	fetch_verified "$KERNEL_URL/vmlinux-up.wasm" "$kernel/vmlinux-up.wasm" "$KERNEL_UP_SHA256"
	fetch_verified "$KERNEL_URL/vmlinux-smp.wasm" "$kernel/vmlinux-smp.wasm" "$KERNEL_SMP_SHA256"

	# The kernels where kernel/build.sh leaves its own (KOUT, KOUT_SMP), then
	# its steps. datadisk fails without mke2fs, and with KW_SMP=1 base does
	# when the kernels are not a pair.
	rm -rf "$work"
	install -D -m 644 "$kernel/vmlinux-up.wasm" "$work/kernel/vmlinux32.wasm"
	install -D -m 644 "$kernel/vmlinux-smp.wasm" "$work/kernel-smp/vmlinux32.wasm"
	for step in datadisk base; do
		KW_BUILD="$work" KW_BASE_OUT="$work/initramfs" KOUT="$work/kernel" KOUT_SMP="$work/kernel-smp" \
			KW_RELEASE=1 KW_SMP=1 "$root/kernel/build.sh" "$step"
	done
	bundle="$work/initramfs/unkernel.wasm"

	abi="$(sed -nE 's/^#define KW_ABI_VERSION ([0-9]+)$/\1/p' "$root/kwemu/include/kw_emu.h")"
	[ -n "$abi" ] || die "no KW_ABI_VERSION in kwemu/include/kw_emu.h"
	# shellcheck disable=SC2016 # JavaScript, not shell
	banner="$(node --input-type=module -e '
		import fs from "node:fs";
		import { pathToFileURL } from "node:url";
		const [abi, lib, file] = process.argv.slice(1); // not lib first: bundle.mjs would run its CLI
		const { CMDLINE_SECTION, DATADISK_SECTION, INITRD_SECTION, SMP_PATCH_SECTION, kernelInfo, sections } = await import(pathToFileURL(lib));
		const wasm = fs.readFileSync(file), info = kernelInfo(wasm), have = new Set(sections(wasm).map((s) => s.name));
		const lost = [INITRD_SECTION, CMDLINE_SECTION, DATADISK_SECTION, SMP_PATCH_SECTION].filter((s) => !have.has(s));
		let error = lost.length ? `no ${lost.join(", ")} section` : "";
		if (!error && info.abi !== Number(abi)) error = `its kernel has kwemu ABI ${info.abi}, kwemu/include/kw_emu.h ${abi}: pin a kernel release that has this one (base/release.sh --check)`;
		if (error) { console.error(`unkernel.wasm: ${error}`); process.exit(1); }
		console.log(info.banner.trim());
	' "$abi" "$root/kernel/tools/bundle.mjs" "$bundle")" || die "not a bundle to release"

	rm -rf "$out"
	mkdir -p "$out"
	install -m 644 "$bundle" "$out/unkernel.wasm"
	node "$root/web/scripts/page-assets.ts" "$out" --base   # the page's files, and their part of base.json
	parts="$(cat "$out/base.json")"
	rm "$out/base.json"
	jq -e --argjson abi "$abi" '.abi == $abi and .kernel and .kernelSmp' <<< "$parts" >/dev/null || die "page-assets.ts: not what a page needs: $parts"
	(cd "$out" && for f in *; do
		jq -n --arg file "$f" --argjson size "$(stat -c %s "$f")" --arg sha256 "$(sha256sum "$f" | cut -d' ' -f1)" \
			'{file: $file, size: $size, sha256: $sha256}'
	done) | jq -s --arg version "$BASE_VERSION" --arg commit "$commit" --arg banner "$banner" --argjson parts "$parts" \
		--arg tag "$KERNEL_TAG" --arg up "$KERNEL_UP_SHA256" --arg smp "$KERNEL_SMP_SHA256" \
		'{version: $version, commit: $commit} + $parts + {banner: $banner,
		kernel_release: {tag: $tag, up_sha256: $up, smp_sha256: $smp}, graphics: {commit: $commit}, files: .}' > "$work/base.json"
	mv "$work/base.json" "$out/base.json"
	jq -r '"base \(.version) (\(.commit)), \(.base), Linux \(.linux), ABI \(.abi), with \(.kernel_release.tag) in '"$out"':",
		(.files[] | "  \(.file)\t\(.size)\t\(.sha256)")' "$out/base.json"
	;;

# The kernels themselves are tested by their own release (kernel/release.sh),
# which boots the test programs; this is about what the bundle adds.
--test)
	need jq sha256sum node
	check_packed
	mkdir -p "$work"
	boot unkernel.wasm 1
	boot unkernel.wasm 2       # with the SMP patch applied
	boot unkernel-up.wasm 1
	boot unkernel-smp.wasm 2
	echo "ok: the base of $out boots"
	;;

--publish)
	need gh jq sha256sum
	check_packed
	version="$(jq -er .version "$out/base.json")" commit="$(jq -er .commit "$out/base.json")" abi="$(jq -er .abi "$out/base.json")" linux="$(jq -er .linux "$out/base.json")" id="$(jq -er .base "$out/base.json")" kernel_tag="$(jq -er .kernel_release.tag "$out/base.json")"
	tag="base-v$version"
	! gh release view "$tag" >/dev/null 2>&1 || die "release $tag exists"
	gh release create "$tag" "${files[@]/#/$out/}" "$out/base.json" --target "$commit" --latest=false --title "$tag" \
		--notes "The base bundle ($id, Linux $linux, kwemu ABI $abi), built from $commit with the kernels of $kernel_tag. \`base.json\` lists each file's size and sha256, the base's id, the kernel's banner and the kernel release with its checksums."
	;;

# These releases are not marked latest, so go through the list.
--check)
	for t in gh jq curl; do command -v "$t" >/dev/null || { echo "base/release.sh: $t not found" >&2; exit 2; }; done
	repo="${KERNEL_URL#https://github.com/}"
	list="$(gh api --paginate "repos/${repo%%/releases/*}/releases?per_page=100" \
		--jq '.[] | select((.draft | not) and (.tag_name | startswith("kernel-v"))) | [.published_at, .tag_name] | @tsv')" || exit 2
	latest="$(sort <<< "$list" | tail -1 | cut -f2)"
	[ -n "$latest" ] || { echo "base/release.sh: no kernel-v* release" >&2; exit 2; }
	if [ "$latest" = "$KERNEL_TAG" ]; then
		echo "base/kernel.pin is the newest kernel release, $latest" >&2
		exit 0
	fi
	lines="$(pin_lines "$latest")" || exit 2
	echo "base/kernel.pin has $KERNEL_TAG, the newest kernel release is $latest; its lines:" >&2
	echo "$lines"
	exit 1
	;;

--pin)
	need curl jq
	lines="$(pin_lines "$2")" || die "cannot read the kernel.json of $2"
	write_pins "$root/base/kernel.pin" "$lines"
	echo "base/kernel.pin has $2 now:"
	echo "$lines"
	;;
esac
