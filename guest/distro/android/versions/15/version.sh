# SPDX-License-Identifier: GPL-2.0-or-later
# Copyright (C) 2026 Aditya Salunkhe
# Android 15, sourced by release.sh: the image pins, the family, the data folder
# name, the SDK, the deltas to the family's trim list, the APEX lines, the
# binaries patch-bins.py patches and the looks' wallpapers.
ANDROID_FAMILY=lineage

# LineageOS 22.2 (Android 15), the build of 2025-10-11 for QEMU's arm64 virt
# machine (lineage_virtio_arm64only, a user build with test keys) from
# github.com/jqssun/android-lineage-qemu, release v2025.10.11: its UTM
# virtual machine, a zip whose member ANDROID_MEMBER is the disk (raw: a GPT
# with the super partition). ANDROID_EPOCH: 2025-10-11T00:00:00Z, every
# file's time and the image's build time.
ANDROID_VERSION=22.2-20251011
ANDROID_ZIP_NAME=UTM-VM-lineage-22.2-20251011-jqssun-virtio_arm64only.zip
ANDROID_URL="https://github.com/jqssun/android-lineage-qemu/releases/download/v2025.10.11/$ANDROID_ZIP_NAME"
ANDROID_SIZE=959333126
ANDROID_SHA256=2c25663c63f634f1cc2033ce41b14de87976652c59a1c2a786df9b3dac459f78
ANDROID_MEMBER=LineageOS_on_arm64.utm/Data/vda.img
ANDROID_MEMBER_SIZE=5368709120
ANDROID_MEMBER_SHA256=662d7879436d9d32f9284f73bfdad670d003357a193f4f29f577944ef01a1a7e
ANDROID_EPOCH=1760140800
ANDROID_MEMBER_KIND=raw
# /data/distros/$ANDROID_DISTRO on the data disk (kw-init): 15's own data.
ANDROID_DISTRO=android15
ANDROID_SDK=35
# The trim list: the family's FAMILY_TRIM less TRIM_DROP (the paths 15 does
# not have), then TRIM_ADD: the Vulkan feature files (the host has no Vulkan;
# 17's vendor hides them itself), LocalContactsBackup and AvatarPicker at
# 15's paths, and the Wi-Fi daemons that 16 and 17 have in the wpa_supplicant
# APEX, with their .rc and VINTF files.
TRIM_DROP="
	system_ext/apex/com.android.hardware.biometrics.fingerprint.virtual.apex
	vendor/apex/com.android.hardware.wpa_supplicant.mainline_common.apex
	product/etc/permissions/android.software.freeform_window_management.xml
	product/etc/permissions/device_virt-android.software.freeform_window_management.xml
	system/priv-app/TelecomShim system_ext/app/LocalContactsBackup system_ext/priv-app/AudioFX
	system/priv-app/PrivateSpace system_ext/priv-app/AvatarPicker system/priv-app/EyeDropper product/app/Canvas
	vendor/bin/hw/android.hardware.camera.provider-V1-external-service
	vendor/etc/init/android.hardware.camera.provider-V1-external-service.rc
	vendor/etc/vintf/manifest/manifest_mainline_common_external-camera-provider-hal.xml
	vendor/etc/external_camera_config.xml vendor/lib64/android.hardware.camera.provider-V1-external-impl.so
	vendor/lib64/camera.device-external-impl.so vendor/lib64/android.hardware.camera.provider-V1-ndk.so
	vendor/lib64/android.hardware.camera.device-V1-ndk.so vendor/lib64/android.hardware.camera.common-V1-ndk.so
	vendor/lib64/android.hardware.camera.metadata-V1-ndk.so
	vendor/lib64/hw/vulkan.lvp_mesa3d.so"
TRIM_ADD="
	vendor/etc/permissions/android.hardware.vulkan.compute-0.prebuilt.xml
	vendor/etc/permissions/android.hardware.vulkan.level-1.prebuilt.xml
	vendor/etc/permissions/android.hardware.vulkan.version-1_3.prebuilt.xml
	vendor/etc/permissions/android.software.vulkan.deqp.level-latest.prebuilt.xml
	product/app/LocalContactsBackup system/priv-app/AvatarPicker
	vendor/bin/hw/wpa_supplicant vendor/etc/init/android.hardware.wifi.supplicant-service.rc
	vendor/etc/vintf/manifest/android.hardware.wifi.supplicant.xml
	vendor/bin/hw/hostapd vendor/etc/init/hostapd.android.rc
	vendor/etc/vintf/manifest/android.hardware.wifi.hostapd.xml"
# 17's APEX lines (versions/17/version.sh says what each keeps and why) less
# the patterns 15's payloads lack: virt's and rkpd's flag files (so their
# lines write out $JARS without them), virt's etc/sysconfig/*.xml,
# adservices' SDK sandbox preinstall list, nfcservices' flag files and boot
# image profile.
ANDROID_APEX_KEEP="
	system/apex/com.android.virt.apex apex_manifest.pb javalib/*.jar etc/classpaths/* \
		app/android.system.virtualmachine.res@*/* lib64/libavf.so \
		lib64/libvirtualizationservice_jni.so lib64/libvirtualmachine_jni.so lib64/android.system.virtualization*-ndk.so \
		bin/virtualizationservice etc/virtualizationservice.rc
	system/apex/com.android.adservices.apex $JARS etc/sdkinfo.pb app/SdkSandbox@*/*
	system/apex/com.android.ondevicepersonalization.apex $JARS etc/sdkinfo.pb
	system/apex/com.android.rkpd.apex apex_manifest.pb javalib/*.jar etc/classpaths/*
	system/apex/com.android.uwb.apex $JARS
	system/apex/com.android.nfcservices.apex apex_manifest.pb javalib/*.jar etc/classpaths/*
	system/apex/com.android.devicelock.apex $JARS etc/sdkinfo.pb"
# The binaries tools/patch-bins.py patches (step 8): microG's signature
# spoofing gate is in libandroid_servers here.
PATCH_TARGETS="init netbpfload libmeminfo libandroid_servers"
# The looks' wallpapers (build.sh step 11), 15's own pair of tools/wallpaper.py's
# palettes, so that it looks unlike 17 (dawn and AOSP's crop).
ANDROID_WALL_LIGHT=ember-day
ANDROID_WALL_DARK=ember-night
