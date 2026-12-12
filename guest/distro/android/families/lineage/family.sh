# SPDX-License-Identifier: GPL-2.0-or-later
# Copyright (C) 2026 Aditya Salunkhe
# The LineageOS family, sourced by release.sh: its trim list, its partitions
# and the steps of build.sh that are LineageOS's own, as functions that
# build.sh calls in its own context (its variables and helpers).

# The stage paths the image leaves out: duplicates of kept apps, apps and
# APEXes for hardware the guest does not have (Twelve: no music on the phone;
# Camelot: Fennec opens PDFs), and what a phone in a browser does not use:
# phone and SIM, printing, backup and transfer, work profiles and system
# updates, dreams and pickers, the serif CJK font (the sans one stays),
# neuralnetworks (no jar; nothing links or maps its libneuralnetworks.so),
# cameraserver and the external camera and Bluetooth HALs (no camera, no
# Bluetooth: each with its program, .rc, VINTF fragment and the libraries
# only it links; zz-kw-android.rc sets config.disable_cameraservice, so
# nothing looks for the camera service); and files nothing on the phone
# loads: the Vulkan drivers but virtio's (ro.hardware.vulkan), the kernel
# modules (the kernel takes none: the vendor's module loader is
# /system/bin/true), vim's runtime files, the boot animation
# (debug.sf.nobootanimation), the asan and hwasan runtimes and simpleperf
# (ubsan stays: libinput, libjxl and libstagefright_wfd link it).
# None is on a class path: an APEX with a jar there is on ANDROID_APEX_KEEP.
# compos stays: its service-compos.jar is on SYSTEMSERVERCLASSPATH.
FAMILY_TRIM="
	product/app/Aperture product/app/ApertureLensLauncher
	product/app/Recorder
	product/app/Jelly
	product/app/Etar product/app/Twelve product/app/Camelot
	product/app/ExactCalculator
	system_ext/priv-app/Seedvault system_ext/priv-app/Updater system_ext/priv-app/EmergencyInfo
	system_ext/priv-app/QuickAccessWallet product/app/PhotoTable system/app/EasterEgg system/priv-app/DeviceAsWebcam
	system_ext/apex/com.android.hardware.biometrics.fingerprint.virtual.apex
	vendor/apex/com.android.hardware.wpa_supplicant.mainline_common.apex
	vendor/apex/com.android.hardware.drm.clearkey.apex vendor/apex/com.android.hardware.cas.apex
	system/apex/com.android.apex.cts.shim.apex
	product/etc/permissions/android.software.freeform_window_management.xml
	product/etc/permissions/device_virt-android.software.freeform_window_management.xml
	system/priv-app/TeleService system/priv-app/TelephonyProvider system/priv-app/MmsService system/app/SimAppDialog
	system/priv-app/TelecomShim system/priv-app/BlockedNumberProvider system_ext/app/WAPPushManager
	system/app/PrintSpooler system/priv-app/BuiltInPrintService system/app/PrintRecommendationService
	system/priv-app/BackupRestoreConfirmation system/priv-app/LocalTransport system/priv-app/SharedStorageBackup
	system/app/WallpaperBackup system_ext/app/LocalContactsBackup
	system/app/CameraExtensionsProxy system/app/SecureElement system/app/BluetoothMidiService system/priv-app/MtpService
	system/priv-app/DeviceDiagnostics system_ext/priv-app/AudioFX
	system/priv-app/ManagedProvisioning system/priv-app/DynamicSystemInstallationService system/priv-app/PrivateSpace
	system/app/CompanionDeviceManager
	system/app/BasicDreams system/priv-app/LiveWallpapersPicker system_ext/priv-app/AvatarPicker system/priv-app/EyeDropper
	product/app/Canvas
	system/apex/com.android.neuralnetworks.apex
	system/fonts/NotoSerifCJK-Regular.ttc
	system/bin/cameraserver system/etc/init/cameraserver.rc system/etc/vintf/manifest/manifest_android.frameworks.cameraservice.service.xml
	vendor/bin/hw/android.hardware.camera.provider-V1-external-service
	vendor/etc/init/android.hardware.camera.provider-V1-external-service.rc
	vendor/etc/vintf/manifest/manifest_mainline_common_external-camera-provider-hal.xml
	vendor/etc/external_camera_config.xml vendor/lib64/android.hardware.camera.provider-V1-external-impl.so
	vendor/lib64/camera.device-external-impl.so vendor/lib64/android.hardware.camera.provider-V1-ndk.so
	vendor/lib64/android.hardware.camera.device-V1-ndk.so vendor/lib64/android.hardware.camera.common-V1-ndk.so
	vendor/lib64/android.hardware.camera.metadata-V1-ndk.so
	vendor/bin/hw/android.hardware.bluetooth-service.default vendor/etc/init/bluetooth-service-default.rc
	vendor/etc/vintf/manifest/bluetooth-service-default.xml vendor/lib64/android.hardware.bluetooth-V1-ndk.so
	vendor/lib64/hw/vulkan.lvp_mesa3d.so vendor/lib64/hw/vulkan.pastel.so
	vendor_dlkm/lib/modules system_ext/usr/share/vim product/media/bootanimation.zip
	system/lib64/libclang_rt.asan-aarch64-android.so system/lib64/bootstrap/libclang_rt.hwasan-aarch64-android.so
	system/bin/simpleperf"
PARTS="system system_ext product vendor odm vendor_dlkm system_dlkm"
TETHERING=system/apex/com.android.tethering.apex

# Steps 2-4: the zip's disk, its logical partitions, the stage.
family_input() {
	# 2. The zip's disk, checked.
	say "2 disk"
	unmount_all
	rm -rf "${work:?}"
	[ -d "$out" ] || { mkdir -p "$out"; owned "$out"; }
	mkdir -p "$work/lp" "$work/bin"
	python3 -I -c 'import shutil, sys, zipfile
with zipfile.ZipFile(sys.argv[1]) as z, z.open(sys.argv[2]) as s, open(sys.argv[3], "wb") as o:
    shutil.copyfileobj(s, o, 1 << 20)' "$zip" "$ANDROID_MEMBER" "$work/disk.$ANDROID_MEMBER_KIND"
	[ "$(stat -c %s "$work/disk.$ANDROID_MEMBER_KIND")" = "$ANDROID_MEMBER_SIZE" ] || die "$ANDROID_MEMBER: not $ANDROID_MEMBER_SIZE B"
	echo "$ANDROID_MEMBER_SHA256  $work/disk.$ANDROID_MEMBER_KIND" | sha256sum -c --status || die "$ANDROID_MEMBER: not the pinned disk ($ANDROID_MEMBER_SHA256)"

	# 3. Its logical partitions.
	say "3 partitions"
	local raw=""
	case "$ANDROID_MEMBER_KIND" in qcow2) ;; raw) raw=--raw ;; *) die "ANDROID_MEMBER_KIND: '$ANDROID_MEMBER_KIND' is not qcow2 or raw" ;; esac
	# shellcheck disable=SC2086
	python3 -I "$tools/super.py" $raw "$work/disk.$ANDROID_MEMBER_KIND" "$work/lp" $PARTS
	rm -f "$work/disk.$ANDROID_MEMBER_KIND"

	# 4. The partitions, read only, copied into the stage.
	say "4 stage"
	for p in $PARTS; do mount_ro "$work/lp/$p.img" "$work/mnt/$p"; done
	mkdir "$S"
	cp -a "$work/mnt/system/." "$S/"
	# the system image's fallback links in the mount points (odm/etc -> /vendor/odm/etc, ...) go: the partitions are there
	for p in $PARTS; do
		[ "$p" = system ] && continue
		find "$S/$p" -mindepth 1 -delete
		cp -a "$work/mnt/$p/." "$S/$p/"
	done
	unmount_all
	rm -rf "$work/lp"
	removed=()
	while IFS= read -r d; do
		removed+=("${d#"$S"}")
		rm -rf "$d"
	done < <(find "$S" -mindepth 1 -maxdepth 2 -type d -name lost+found | LC_ALL=C sort)
	[ "${#removed[@]}" -gt 0 ] || die "no lost+found in the stage"
}

# Step 6's first part: every compressed APEX expanded.
family_capex() {
	capex=()
	for d in system/apex system_ext/apex product/apex vendor/apex; do
		[ -d "$S/$d" ] || continue
		python3 -I "$tools/apex.py" expand "$S/$d" > "$work/capex.txt"
		while IFS= read -r c; do capex+=("/$d/$c"); done < "$work/capex.txt"
	done
	echo "capex expanded: ${#capex[@]}"
}

family_apex_put() {
	# 7. Each ANDROID_APEX_KEEP APEX keeps the rest of its payload (its jars are
	# on a class path), made from step 6's tar with trim.py's XML edits, as zstd
	# erofs with a UUID of its contents and the image's time.
	say "7 APEXes"
	for i in "${!apex_keep[@]}"; do
		read -r a _ <<<"${apex_keep[$i]}"
		K="$work/apex-keep/$i" b=${a##*/}
		python3 -I "$tools/apex.py" edit "$K/fs.tar" "$K/xml"
		"$erofs/mkfs.erofs" --quiet --tar=f -U "$(uuid_of "android/${b#com.android.}/$(sha256sum < "$K/fs.tar" | cut -d' ' -f1)")" \
			-T "$ANDROID_EPOCH" --mkfs-time -zzstd,level=9 -C65536 "$K/new.img" "$K/fs.tar"
		python3 -I "$tools/apex.py" put "$S/$a" "$K/new.img"
	done
}

# The binaries patch-bins.py knows, by name: where each is in the stage and
# how it is installed. A name not here stops the build.
family_patch_known() {
	case "$1" in init | netbpfload | libmeminfo | libandroid_runtime | libandroid_servers) ;; *) die "PATCH_TARGETS: no patch target '$1'" ;; esac
}

family_patches() {
	# 8. The binary patches (each checks its input's sha256 and bytes).
	say "8 binary patches"
	local n
	for n in $PATCH_TARGETS; do family_patch_known "$n"; done
	for n in $PATCH_TARGETS; do
		case "$n" in
		init) cp "$S/system/bin/init" "$work/bin/init" ;;
		netbpfload)
			python3 -I "$tools/apex.py" fs "$S/$TETHERING" "$work/tethering.img"
			mount_ro "$work/tethering.img" "$work/apex-mnt/tethering"
			cp "$work/apex-mnt/tethering/bin/netbpfload" "$work/bin/netbpfload"
			unmount_all
			rm -f "$work/tethering.img"
			;;
		*) cp "$S/system/lib64/$n.so" "$work/bin/$n.so" ;;
		esac
	done
	for n in $PATCH_TARGETS; do
		case "$n" in
		init | netbpfload) python3 -I "$tools/patch-bins.py" --release "$ANDROID_RELEASE" "$n" "$work/bin/$n" "$work/bin/$n.patched" ;;
		*) python3 -I "$tools/patch-bins.py" --release "$ANDROID_RELEASE" "$n" "$work/bin/$n.so" "$work/bin/$n.so.patched" ;;
		esac
	done
	for n in $PATCH_TARGETS; do
		case "$n" in
		init) install -m 0755 -o 0 -g 2000 "$work/bin/init.patched" "$S/system/bin/init" ;;
		# bound over the tethering APEX's at post-fs-data (zz-kw-android.rc)
		netbpfload) install -m 0755 -o 0 -g 0 "$work/bin/netbpfload.patched" "$S/usr/lib/kw-android/netbpfload" ;;
		# written into the image's file, which keeps its mode, owner and SELinux label
		*) cat "$work/bin/$n.so.patched" > "$S/system/lib64/$n.so" ;;
		esac
	done
	# shellcheck disable=SC2086
	patches=$(python3 -I "$tools/patch-bins.py" --list --release "$ANDROID_RELEASE" $PATCH_TARGETS)
}

family_labels() {
	# 12. SELinux labels of the files and folders the build put in (the policy
	# is loaded: init's selinux_setup); the rest keep the input's. Their owner is
	# root, their modes 0644 and 0755 (umask, install_tree). /usr holds the
	# image's kw files (kw-init, kw-distro, kw-image, kw-android), /usr/local is
	# the image's alone in the overlay root.
	say "12 labels"
	mapfile -t added < <(for t in "${rootfs_trees[@]}"; do (cd "$t" && find . -type f ! -name '*.license' -printf '/%P\n'); done |
		LC_ALL=C sort)
	python3 -I - "$S" "${added[@]}" "${newdirs[@]}" -- "${applabels[@]}" "${looklabels[@]}" <<'EOF'
import os, sys
s = sys.argv[1]
sep = sys.argv.index("--")
added, apps = sys.argv[2:sep], sys.argv[sep + 1:]
L = {p: "vendor_configs_file" if p.startswith("/vendor/") else "system_file" for p in added}
L.update({p: "system_file" for p in apps})
L.update({"/system/bin/init": "init_exec", "/usr/lib/kw-android/netbpfload": "bpfloader_exec",
          "/system/etc/cgroups.json": "system_file"})
L.update({p: "system_file" for p in ("/usr/lib/kw-distro", "/usr/local/sbin/kw-init")})
for p, t in sorted(L.items()):
    os.setxattr(s + p, "security.selinux", f"u:object_r:{t}:s0\0".encode())
print("labelled", len(L), "paths")
EOF
}
