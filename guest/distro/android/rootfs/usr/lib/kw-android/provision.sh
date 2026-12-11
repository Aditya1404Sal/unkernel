#!/system/bin/sh
# SPDX-License-Identifier: GPL-2.0-or-later
# Copyright (C) 2026 Aditya Salunkhe
# What LineageSetupWizard (left out of the image) sets when its setup is done,
# as soon as the settings service answers, so that SystemUI starts on a set-up
# device (it would apply its colours again once the setup is done); then, once
# on a fresh data disk, the three animation scales at 0.5 and the first look
# (look.sh first), before SystemUI and the launcher start. Once the boot
# completed: Show taps off on a fresh data disk, no lock screen (none is set
# up: swipe only) and Home; then the browser: Fennec holds the browser role
# unless a browser already does; then look.sh follows the night mode.
# Started by zz-kw-android.rc at post-fs-data.

k=/dev/kmsg
n=0
until [ -n "$(settings get global device_provisioned 2>/dev/null)" ] || [ $n -ge 360 ]; do sleep 0.5; n=$((n + 1)); done
settings put global device_provisioned 1
settings put secure user_setup_complete 1
settings put secure tv_user_setup_complete 1
# Once, on a fresh data disk: the animation scales at 0.5 (a visitor's own choice later stays) and the first look; and
# once the boot completed, Show taps off (this build turns it on then, and with touch input a held finger leaves a
# grey spot).
look=/data/local/tmp/kw/look
fresh=
if [ ! -e $look ]; then
	fresh=1
	settings put global window_animation_scale 0.5
	settings put global transition_animation_scale 0.5
	settings put global animator_duration_scale 0.5
	sh /usr/lib/kw-android/look.sh first
fi
until [ "$(getprop sys.boot_completed)" = 1 ]; do sleep 1; done
[ -z "$fresh" ] || settings put system show_touches 0
locksettings set-disabled true > /dev/null 2>&1
wm dismiss-keyguard > /dev/null 2>&1
am start -a android.intent.action.MAIN -c android.intent.category.HOME > /dev/null 2>&1
echo "unkwatch: provisioned ($(settings get global device_provisioned) $(settings get secure user_setup_complete) lockscreen.disabled=$(locksettings get-disabled 2>&1))" > $k
r=android.app.role.BROWSER
[ -n "$(cmd role get-role-holders $r)" ] || cmd role add-role-holder $r org.mozilla.fennec_fdroid
echo "unkwatch: browser role $(cmd role get-role-holders $r)" > $k
echo "unkwatch: look $(cat $look)" > $k
start kwlook
