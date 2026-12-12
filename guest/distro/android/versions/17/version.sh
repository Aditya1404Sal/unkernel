# SPDX-License-Identifier: GPL-2.0-or-later
# Copyright (C) 2026 Aditya Salunkhe
# Android 17, sourced by release.sh: the image pins, the family, the data folder
# name, the SDK, the deltas to the family's trim list, the APEX lines and the
# binaries patch-bins.py patches.
ANDROID_FAMILY=lineage
# The dark wallpaper is ocean night; the light one stays the default, dawn.
ANDROID_WALL_DARK=ocean-night

# LineageOS 24.0 (Android 17), the build of 2026-11-29 for QEMU's arm64 virt
# machine (lineage_virtio_arm64only, a user build with test keys) from
# github.com/jqssun/android-lineage-qemu, release v2026.11.29: its UTM
# virtual machine, a zip whose member ANDROID_MEMBER is the disk (qcow2: a
# GPT with the super partition). ANDROID_EPOCH: 2026-11-29T00:00:00Z, every
# file's time and the image's build time.
ANDROID_VERSION=24.0-20261129
ANDROID_ZIP_NAME=UTM-VM-lineage-24.0-20261129-jqssun-virtio_arm64only.zip
ANDROID_URL="https://github.com/jqssun/android-lineage-qemu/releases/download/v2026.11.29/$ANDROID_ZIP_NAME"
ANDROID_SIZE=1122574226
ANDROID_SHA256=a3f70a6fb2b354fe15a18daeaaeae55617d0436c5e4a1e40b710adf51fcc2480
ANDROID_MEMBER=LineageOS_on_arm64.utm/Data/vda.qcow2
ANDROID_MEMBER_SIZE=2230714368
ANDROID_MEMBER_SHA256=f65e2a3b878b211d6dacec4a18398cc791d8a411c9a82446c9a61f6f9c3627ef
ANDROID_EPOCH=1795910400
ANDROID_MEMBER_KIND=qcow2
# /data/distros/$ANDROID_DISTRO on the data disk (kw-init), "android" so that
# today's data disks and saved phones stay 17's.
ANDROID_DISTRO=android
ANDROID_SDK=37
# The trim list: the family's FAMILY_TRIM less TRIM_DROP, then TRIM_ADD.
TRIM_DROP=""
TRIM_ADD=""
# The APEXes that keep only part of their payload, one a line: the stage path,
# then fnmatch patterns on the payload's paths (its links stay). Each keeps
# $JARS: its manifest, the jars and etc/classpaths (derive_classpath, the
# boot class path or system_server), its aconfig flag files; what else goes
# names its packages (trim.py). Two with jars there stay whole: npumanager
# (the rest is the JNI library service-npumanager loads, with the libraries it
# links) and healthfitness (its HealthConnectController defines the health
# permissions the platform's split permissions name: without it system_server
# stops at its start, "Unknown implicit permission").
#   virt.apex: the app that defines the AVF permissions, the preinstall list
#     (trim.py drops the left-out apps' entries), the library its manifest
#     provides (libavf) and the JNI libraries framework-virtualization.jar
#     loads with the two they link, and virtualizationservice with its .rc:
#     the APEX's VirtualizationSystemService, which system_server starts
#     whatever the device's features, waits after each uninstall for
#     android.system.virtualizationmaintenance, a lazy service only that .rc
#     declares. Out: virtmgr, crosvm and the other programs, their .rc and
#     VINTF files, the microdroid images and firmware, VmTerminalApp and
#     EmptyPayloadApp. There is no hypervisor (ro.boot.hypervisor.* unset),
#     so AVF reports no VM capability either way.
#   adservices: SdkSandbox and its preinstall entry (PackageManager stops
#     the boot unless there is one SDK sandbox package), etc/sdkinfo.pb
#     (derive_sdk's extension versions). Out: AdServicesApk and the two JNI
#     libraries only it loads.
#   ondevicepersonalization: out its two apps and the JNI libraries they load.
#   rkpd: out rkpdapp.
#   uwb: out service-uwb's JNI library with the three it links (no UWB
#     hardware: nothing loads it), and ServiceUwbResources.
#   nfcservices: its boot image profile. Out: the NFC app, its JNI library
#     and its libnfc-nci.conf (no NFC hardware).
#   devicelock: out DeviceLockController and the XML that declares the
#     device_lock feature with its permissions, so system_server no longer
#     starts DeviceLockService (service-devicelock) for it.
ANDROID_APEX_KEEP="
	system/apex/com.android.virt.apex $JARS app/android.system.virtualmachine.res@*/* etc/sysconfig/*.xml lib64/libavf.so \
		lib64/libvirtualizationservice_jni.so lib64/libvirtualmachine_jni.so lib64/android.system.virtualization*-ndk.so \
		bin/virtualizationservice etc/virtualizationservice.rc
	system/apex/com.android.adservices.apex $JARS etc/sdkinfo.pb app/SdkSandbox@*/* \
		etc/sysconfig/preinstalled-packages-com.android.sdksandbox.xml
	system/apex/com.android.ondevicepersonalization.apex $JARS etc/sdkinfo.pb
	system/apex/com.android.rkpd.apex $JARS
	system/apex/com.android.uwb.apex $JARS
	system/apex/com.android.nfcservices.apex $JARS etc/boot-image.prof
	system/apex/com.android.devicelock.apex $JARS etc/sdkinfo.pb"
# The binaries tools/patch-bins.py patches (step 8).
PATCH_TARGETS="init netbpfload libmeminfo libandroid_runtime"
