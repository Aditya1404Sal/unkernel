#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-2.0-or-later
# Copyright (C) 2026 Aditya Salunkhe
# Builds zstd (zstd/pins.sh) for snapshot sets:
#
#   zstd/build.sh wasm     the page's decoder, $build/zstd/zsd.wasm: lib/common
#                          and lib/decompress with zstd/zsd.c, zig cc (Zig 0.16,
#                          $ZIG or zig on PATH); js/core/zstd-wasm.ts embeds it
#   zstd/build.sh native   this host's cc: $build/zstd/libzstd.a (compress and
#                          decompress) and the set encoder $build/zstd/pdiff
#                          (zstd/pdiff.c) linked against it
#
# $build is $KW_BUILD, default vendor/build. The source is $ZSTD_TARBALL, else
# vendor/downloads/zstd-$ZSTD_VERSION.tar.gz, downloaded once; either is
# checked against ZSTD_SHA256. kernel/tools/env.sh is not sourced: its
# `realpath -m` stops the script on macOS, where `native` runs.
set -eu
root="$(cd "$(dirname "$0")/.." && pwd)"
. "$root/zstd/pins.sh"
mode=${1:-}
case "$mode" in
wasm | native) ;;
*) echo "usage: $0 wasm|native" >&2; exit 2 ;;
esac
export LC_ALL=C
build="${KW_BUILD:-$root/vendor/build}"
mkdir -p "$build"
build="$(cd "$build" && pwd)"
out="$build/zstd"
if [ "$mode" = wasm ]; then
	zig="${ZIG:-zig}"
	v="$("$zig" version 2>/dev/null)" || { echo "zstd: no zig (Zig 0.16: put it on PATH or set ZIG)" >&2; exit 1; }
	case "$v" in 0.16.*) ;; *) echo "zstd: zig $v, need 0.16" >&2; exit 1 ;; esac
fi

sum_ok() { [ "$(shasum -a 256 "$1" | cut -d' ' -f1)" = "$ZSTD_SHA256" ]; }
tgz="${ZSTD_TARBALL:-}"
if [ -z "$tgz" ]; then
	tgz="$root/vendor/downloads/zstd-$ZSTD_VERSION.tar.gz"
	if [ ! -f "$tgz" ] || ! sum_ok "$tgz"; then
		mkdir -p "$(dirname "$tgz")"
		curl -fL --retry 3 -o "$tgz.part" "$ZSTD_URL"
		sum_ok "$tgz.part" || { echo "zstd: $ZSTD_URL does not match ZSTD_SHA256" >&2; rm -f "$tgz.part"; exit 1; }
		mv "$tgz.part" "$tgz"
	fi
fi
[ -f "$tgz" ] && sum_ok "$tgz" || { echo "zstd: $tgz is not zstd-$ZSTD_VERSION.tar.gz (sha256 $ZSTD_SHA256)" >&2; exit 1; }

work=$(mktemp -d "${TMPDIR:-/tmp}/zstd-build.XXXXXX")
trap 'rm -rf "$work"' EXIT
tar -xzf "$tgz" -C "$work"
z="$work/zstd-$ZSTD_VERSION/lib"
mkdir -p "$out"
flags=(-O3 -DNDEBUG -DZSTD_DISABLE_ASM -DZSTD_LEGACY_SUPPORT=0 -DZSTD_TRACE=0 -I "$z" "-ffile-prefix-map=$work/=" "-ffile-prefix-map=$root/=")

case "$mode" in
wasm)
	# wasi-libc's headers only: zsd.c provides malloc, and nothing else of libc is linked.
	cc=("$zig" cc -target wasm32-wasi)
	objs=()
	for f in common/debug common/entropy_common common/error_private common/fse_decompress common/xxhash \
		common/zstd_common decompress/huf_decompress decompress/zstd_ddict decompress/zstd_decompress \
		decompress/zstd_decompress_block; do
		o="$work/${f##*/}.o"
		"${cc[@]}" "${flags[@]}" -msimd128 -mbulk-memory -c "$z/$f.c" -o "$o"
		objs+=("$o")
	done
	"${cc[@]}" "${flags[@]}" -msimd128 -mbulk-memory -c "$root/zstd/zsd.c" -o "$work/zsd.o"
	objs+=("$work/zsd.o")
	# The stack comes first in memory; a one-shot decode needs a few KB of it.
	"${cc[@]}" -nostdlib -Wl,--no-entry -Wl,-z,stack-size=65536 -Wl,--gc-sections \
		-Wl,--strip-all -o "$out/zsd.wasm" "${objs[@]}"
	ls -l "$out/zsd.wasm"
	;;
native)
	objs=()
	for f in "$z"/common/*.c "$z"/compress/*.c "$z"/decompress/*.c; do
		o="$work/$(basename "$f" .c).o"
		"${CC:-cc}" "${flags[@]}" -c "$f" -o "$o"
		objs+=("$o")
	done
	rm -f "$out/libzstd.a" "$out/pdiff"
	"${AR:-ar}" rcs "$out/libzstd.a" "${objs[@]}"
	"${CC:-cc}" "${flags[@]}" -pthread -o "$out/pdiff" "$root/zstd/pdiff.c" "$out/libzstd.a"
	ls -l "$out/libzstd.a" "$out/pdiff"
	;;
esac
