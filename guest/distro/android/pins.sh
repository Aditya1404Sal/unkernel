# SPDX-License-Identifier: GPL-2.0-or-later
# Copyright (C) 2026 Aditya Salunkhe
# Pinned inputs of the android image (build.sh), sourced.
#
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

# The preinstalled apps: F-Droid's builds as $ANDROID_APPS_URL/FILE serves
# them, each "FILE SHA256" (sources linked from f-droid.org/packages/PACKAGE).
# F-Droid keeps an app's newest versions in its repo and moves older ones to
# its archive, $ANDROID_APPS_ARCHIVE_URL/FILE, where the build then gets it.
# Calculator, Notes and File Manager (Fossify), 2048 (Privacy Friendly),
# Etar and FOSS Browser: GPL-3.0 or later, as F-Droid signed them. Fennec
# F-Droid 160.0.1 (MPL-2.0): the default browser, its native libraries
# extracted into the image and its APK changed and signed again (apk-edits).
# Aurora Store 77 (GPL-3.0 or later), as F-Droid signed it.
ANDROID_APPS_URL="https://f-droid.org/repo"
ANDROID_APPS_ARCHIVE_URL="https://f-droid.org/archive"
ANDROID_APPS=(
	"org.fossify.math_10.apk 7c5443c22d6d62c67dfe80df33ea9161ff0fa440f92590bcb45d7008b57613ed"
	"org.fossify.notes_13.apk 5a56e0e39cc488e1f3b947d3801006d3b7450ec73c67f03195c64c5fd3b6bced"
	"org.secuso.privacyfriendly2048_100.apk 02c799d3d582669daf2acf920093c68d2933f60aa937bb72fa2a805557233fe8"
	"org.fossify.filemanager_16.apk 6e4656b8947966a2853681691bb0005e802ee89983fb141ec0f7186497dcd5f4"
	"de.baumann.browser_159.apk 3cb274f869f777c8b420fd55a822eca72e11e22906161b07accd19b5c8be7b36"
	"ws.xsoh.etar_57.apk dae01d93c8920aa63845868db2190bcc4aa6ff8410b1289de1ce27b1bb89c599"
	"org.mozilla.fennec_fdroid_1600120.apk 657e5cdc11fae8e14676a4f96c82f665bac792f6f989e2838700e7356656e0d8"
	"com.aurora.store_77.apk 925f1ab362c0dab909df1329599fdcbe7b8f1191b07da4f5b270091416296c1d"
)
# The apps whose native libraries the build extracts into
# product/app/PACKAGE/lib/arm64 (their nativeLibraryDir): those compressed in
# the APK, which a system app never extracts itself.
ANDROID_APPS_LIBS=(org.mozilla.fennec_fdroid)

# The privileged apps, "FILE SHA256 URL": microG 0.3.18.252432 (Apache-2.0),
# GmsCore and its Companion (the Play Store stand-in), the release builds of
# github.com/microg/GmsCore. Each goes into /product/priv-app/PACKAGE as it
# is: the signature spoofing checks microG's own certificate, so these APKs
# are never changed or signed again. PACKAGE is the file name before its "-".
ANDROID_PRIV_APPS_URL="https://github.com/microg/GmsCore/releases/download/v0.3.18.252432"
ANDROID_PRIV_APPS=(
	"com.google.android.gms-252432036.apk 1094fa60ace2367ac52bd08d1bd4f33fa8144ba930e355121b28234b8ebbf382 $ANDROID_PRIV_APPS_URL/com.google.android.gms-252432036.apk"
	"com.android.vending-84022636.apk 3f1bde2f72bca746fbb53b61a32c2a85fcb026f886ee96d6fe9a05de9a6c6d5b $ANDROID_PRIV_APPS_URL/com.android.vending-84022636.apk"
)
# The privileged apps whose compressed native libraries are extracted too
# (into product/priv-app/PACKAGE/lib/arm64).
ANDROID_PRIV_APPS_LIBS=(com.google.android.gms)
