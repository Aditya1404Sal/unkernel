# SPDX-License-Identifier: GPL-2.0-or-later
# Copyright (C) 2026 Aditya Salunkhe
# Android 16, sourced by release.sh: the image pins, the family, the data folder
# name, the SDK, the deltas to the family's trim list, the APEX lines, the
# binaries patch-bins.py patches and the looks' wallpapers.
ANDROID_FAMILY=lineage

# LineageOS 23.2 (Android 16), the build of 2026-10-19 for QEMU's arm64 virt
# machine (lineage_virtio_arm64only, a user build with test keys) from
# github.com/jqssun/android-lineage-qemu, release v2026.10.18: its UTM
# virtual machine, a zip whose member ANDROID_MEMBER is the disk (qcow2: a
# GPT with the super partition). ANDROID_EPOCH: 2026-10-19T00:00:00Z, every
# file's time and the image's build time.
ANDROID_VERSION=23.2-20261019
ANDROID_ZIP_NAME=UTM-VM-lineage-23.2-20261019-jqssun-virtio_arm64only.zip
ANDROID_URL="https://github.com/jqssun/android-lineage-qemu/releases/download/v2026.10.18/$ANDROID_ZIP_NAME"
ANDROID_SIZE=1121501784
ANDROID_SHA256=171c0d215899d68f070fd45aea05ddb25737cf4ff16a25468e7cafbc65f4d8c9
ANDROID_MEMBER=LineageOS_on_arm64.utm/Data/vda.qcow2
ANDROID_MEMBER_SIZE=2255945728
ANDROID_MEMBER_SHA256=c029184fe55eeb83556067ce64f3a6ec3efee71f4ffeff491f27944a1b22c7a6
ANDROID_EPOCH=1792368000
ANDROID_MEMBER_KIND=qcow2
# /data/distros/$ANDROID_DISTRO on the data disk (kw-init): 16's own data.
ANDROID_DISTRO=android16
ANDROID_SDK=36
# The trim list: the family's FAMILY_TRIM less TRIM_DROP (the paths 16 does
# not have), then TRIM_ADD: the Vulkan feature files (the host has no Vulkan;
# 17's vendor hides them itself).
TRIM_DROP="
	system_ext/apex/com.android.hardware.biometrics.fingerprint.virtual.apex
	system/priv-app/TelecomShim system_ext/priv-app/AudioFX system/priv-app/EyeDropper product/app/Canvas
	vendor/bin/hw/android.hardware.camera.provider-V1-external-service
	vendor/etc/init/android.hardware.camera.provider-V1-external-service.rc
	vendor/etc/vintf/manifest/manifest_mainline_common_external-camera-provider-hal.xml
	vendor/etc/external_camera_config.xml vendor/lib64/android.hardware.camera.provider-V1-external-impl.so
	vendor/lib64/camera.device-external-impl.so vendor/lib64/android.hardware.camera.provider-V1-ndk.so
	vendor/lib64/android.hardware.camera.device-V1-ndk.so vendor/lib64/android.hardware.camera.common-V1-ndk.so
	vendor/lib64/android.hardware.camera.metadata-V1-ndk.so"
TRIM_ADD="
	vendor/etc/permissions/android.hardware.vulkan.compute-0.prebuilt.xml
	vendor/etc/permissions/android.hardware.vulkan.level-1.prebuilt.xml
	vendor/etc/permissions/android.hardware.vulkan.version-1_3.prebuilt.xml
	vendor/etc/permissions/android.software.vulkan.deqp.level-latest.prebuilt.xml"
# 17's APEX lines (versions/17/version.sh says what each keeps and why) less
# the patterns 16's payloads lack: virt's etc/sysconfig/*.xml, adservices'
# SDK sandbox preinstall list and nfcservices' boot image profile.
ANDROID_APEX_KEEP="
	system/apex/com.android.virt.apex $JARS app/android.system.virtualmachine.res@*/* lib64/libavf.so \
		lib64/libvirtualizationservice_jni.so lib64/libvirtualmachine_jni.so lib64/android.system.virtualization*-ndk.so \
		bin/virtualizationservice etc/virtualizationservice.rc
	system/apex/com.android.adservices.apex $JARS etc/sdkinfo.pb app/SdkSandbox@*/*
	system/apex/com.android.ondevicepersonalization.apex $JARS etc/sdkinfo.pb
	system/apex/com.android.rkpd.apex $JARS
	system/apex/com.android.uwb.apex $JARS
	system/apex/com.android.nfcservices.apex $JARS
	system/apex/com.android.devicelock.apex $JARS etc/sdkinfo.pb"
# The binaries tools/patch-bins.py patches (step 8): microG's signature
# spoofing gate is in libandroid_servers here.
PATCH_TARGETS="init netbpfload libmeminfo libandroid_servers"
# The looks' wallpapers (build.sh step 11), 16's own pair of tools/wallpaper.py's
# palettes, so that it looks unlike 17 (dawn and AOSP's crop).
ANDROID_WALL_LIGHT=teal-day
ANDROID_WALL_DARK=teal-night
