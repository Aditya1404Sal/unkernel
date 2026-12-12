# SPDX-License-Identifier: GPL-2.0-or-later
# Copyright (C) 2026 Aditya Salunkhe
# The android release build.sh builds, ANDROID_RELEASE (default 17), sourced:
# pins.sh (the shared pins), versions/$ANDROID_RELEASE/version.sh (the image
# pins, the data folder name, the SDK, the trim deltas, the APEX lines, the
# patch targets; the looks' wallpapers ANDROID_WALL_LIGHT and
# ANDROID_WALL_DARK, dawn and crop where it sets none), then
# families/$ANDROID_FAMILY/family.sh (the family's trim list and steps). It
# sets ver_dir, fam_dir and the arrays trim (FAMILY_TRIM less TRIM_DROP, then
# TRIM_ADD; or KW_ANDROID_TRIM), apex_keep (one ANDROID_APEX_KEEP line each;
# or KW_ANDROID_APEX_KEEP's) and rootfs_trees (rootfs/, the family's, the
# version's: those there, in that order).
# KW_ANDROID_VERSIONS=DIR reads the versions from DIR (tests).
#
#   bash release.sh --print   the release's inputs, one per line (tools/test_shim.py;
#                             wall_light and wall_dark only where version.sh sets one)
#
# Bash 3.2 (macOS's) runs it too: no mapfile, no associative arrays, and only
# tools macOS and Linux both have.

die() { echo "android: $*" >&2; exit 1; }

rel_print=false
if [ "${BASH_SOURCE[0]}" = "$0" ]; then
	set -euo pipefail
	[ "$*" = --print ] || { echo "usage: bash release.sh --print" >&2; exit 2; }
	rel_print=true
fi
rel_here=$(CDPATH= cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)

# rel_name WORD: true if WORD is a name, [a-z0-9]+ (no locale's ranges).
rel_name() {
	case "$1" in "" | *[!abcdefghijklmnopqrstuvwxyz0123456789]*) return 1 ;; esac
}
# rel_has WORD LIST...: true if WORD is one of LIST.
rel_has() {
	local w=$1
	shift
	case " $* " in *" $w "*) return 0 ;; esac
	return 1
}

ANDROID_RELEASE=${ANDROID_RELEASE-17}
rel_name "$ANDROID_RELEASE" || die "ANDROID_RELEASE: '$ANDROID_RELEASE' is not a release name ([a-z0-9]+)"
ver_dir=${KW_ANDROID_VERSIONS:-$rel_here/versions}/$ANDROID_RELEASE
[ -f "$ver_dir/version.sh" ] || die "no ${KW_ANDROID_VERSIONS:-versions}/$ANDROID_RELEASE/version.sh (ANDROID_RELEASE)"

. "$rel_here/pins.sh"
# Set before version.sh: its ANDROID_APEX_KEEP lines expand $JARS.
JARS="apex_manifest.pb javalib/*.jar etc/classpaths/* etc/aconfig_flags.pb etc/flag.* etc/package.map"
# Only version.sh picks the wallpapers, never the caller's environment.
unset ANDROID_WALL_LIGHT ANDROID_WALL_DARK
. "$ver_dir/version.sh"
if ! rel_name "${ANDROID_FAMILY-}" || [ ! -f "$rel_here/families/$ANDROID_FAMILY/family.sh" ]; then
	die "ANDROID_FAMILY: no family '${ANDROID_FAMILY-}' (families/NAME/family.sh)"
fi
rel_name "${ANDROID_DISTRO-}" || die "ANDROID_DISTRO: '${ANDROID_DISTRO-}' is not a data folder name ([a-z0-9]+)"
# The looks' wallpapers (build.sh step 11): a palette of tools/wallpaper.py, or crop (AOSP's default wallpaper's
# rectangle). rel_wall: version.sh sets one.
rel_wall=${ANDROID_WALL_LIGHT+set}${ANDROID_WALL_DARK+set}
ANDROID_WALL_LIGHT=${ANDROID_WALL_LIGHT-dawn}
ANDROID_WALL_DARK=${ANDROID_WALL_DARK-crop}
if [ -n "$rel_wall" ]; then
	rel_pal=$(python3 -I "$rel_here/tools/wallpaper.py" names) || die "tools/wallpaper.py names failed"
	for rel_k in ANDROID_WALL_LIGHT ANDROID_WALL_DARK; do
		rel_ok=false
		for rel_p in crop $rel_pal; do
			if [ "${!rel_k}" = "$rel_p" ]; then rel_ok=true; fi
		done
		"$rel_ok" || die "$rel_k: '${!rel_k}' is not crop or a palette of tools/wallpaper.py ($rel_pal)"
	done
fi
fam_dir=$rel_here/families/$ANDROID_FAMILY
. "$fam_dir/family.sh"

# The stage paths the image leaves out, trailing slashes cut: words, not patterns.
set -f
if [ -n "${KW_ANDROID_TRIM+set}" ]; then
	trim=(${KW_ANDROID_TRIM})
else
	rel_fam=(${FAMILY_TRIM-})
	rel_drop=(${TRIM_DROP-})
	rel_add=(${TRIM_ADD-})
	[ "${#rel_fam[@]}" = 0 ] || rel_fam=("${rel_fam[@]%/}")
	[ "${#rel_drop[@]}" = 0 ] || rel_drop=("${rel_drop[@]%/}")
	[ "${#rel_add[@]}" = 0 ] || rel_add=("${rel_add[@]%/}")
	for rel_p in ${rel_drop[@]+"${rel_drop[@]}"}; do
		rel_has "$rel_p" ${rel_fam[@]+"${rel_fam[@]}"} || die "TRIM_DROP: $rel_p is not in FAMILY_TRIM"
	done
	for rel_p in ${rel_add[@]+"${rel_add[@]}"}; do
		if rel_has "$rel_p" ${rel_fam[@]+"${rel_fam[@]}"}; then die "TRIM_ADD: $rel_p is in FAMILY_TRIM already"; fi
	done
	trim=()
	for rel_p in ${rel_fam[@]+"${rel_fam[@]}"}; do
		if ! rel_has "$rel_p" ${rel_drop[@]+"${rel_drop[@]}"}; then trim+=("$rel_p"); fi
	done
	trim+=(${rel_add[@]+"${rel_add[@]}"})
fi
set +f
[ "${#trim[@]}" = 0 ] || trim=("${trim[@]%/}")

apex_keep=()
while IFS= read -r rel_l; do
	apex_keep+=("$rel_l")
done < <(sed -e 's/^[[:space:]]*//' -e '/^$/d' <<<"${KW_ANDROID_APEX_KEEP-$ANDROID_APEX_KEEP}")
printf '%s\n' ${apex_keep[@]+"${apex_keep[@]}"} | grep -q '^system/apex/com\.android\.virt\.apex[[:space:]]' ||
	die "ANDROID_APEX_KEEP has no virt.apex line: its lz4 payload does not mount"

rootfs_trees=()
for rel_t in "$rel_here/rootfs" "$fam_dir/rootfs" "$ver_dir/rootfs"; do
	if [ -d "$rel_t" ]; then rootfs_trees+=("$rel_t"); fi
done

if "$rel_print"; then
	echo "release=$ANDROID_RELEASE"
	echo "family=$ANDROID_FAMILY"
	echo "distro=$ANDROID_DISTRO"
	echo "sdk=$ANDROID_SDK"
	echo "version=$ANDROID_VERSION"
	echo "zip=$ANDROID_ZIP_NAME $ANDROID_SIZE $ANDROID_SHA256 $ANDROID_URL"
	echo "member=$ANDROID_MEMBER $ANDROID_MEMBER_KIND $ANDROID_MEMBER_SIZE $ANDROID_MEMBER_SHA256"
	echo "epoch=$ANDROID_EPOCH"
	if [ -n "$rel_wall" ]; then
		echo "wall_light=$ANDROID_WALL_LIGHT"
		echo "wall_dark=$ANDROID_WALL_DARK"
	fi
	set -f
	for rel_p in $PATCH_TARGETS; do echo "patch=$rel_p"; done
	for rel_p in ${trim[@]+"${trim[@]}"}; do echo "trim=$rel_p"; done
	for rel_l in ${apex_keep[@]+"${apex_keep[@]}"}; do
		rel_w=($rel_l)
		echo "apex_keep=${rel_w[*]}"
	done
	set +f
	# what install_tree installs: files and links, not the .license files
	for rel_t in "${rootfs_trees[@]}"; do
		(cd "$rel_t" && find . \( -type f -o -type l \) ! -name '*.license')
	done | sed -e 's|^\./|file=|' | LC_ALL=C sort -u
	for rel_f in restore-files warm-files apk-edits; do
		rel_s=$(sha256sum < "$ver_dir/$rel_f" | cut -d' ' -f1)
		echo "list=$rel_f $rel_s"
	done
fi
