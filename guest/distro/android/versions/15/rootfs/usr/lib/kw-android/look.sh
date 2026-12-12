#!/system/bin/sh
# SPDX-License-Identifier: GPL-2.0-or-later
# Copyright (C) 2026 Aditya Salunkhe
# The image's two looks follow Android's night mode (quick settings' dark
# theme, or `cmd uimode night yes|no` from the host). Light: the pastel
# wallpaper, Tonal spot colours from it, coloured icons, squircle. Dark:
# AOSP's wallpaper cropped to its dark half, Expressive colours from it,
# themed icons, circle. Lineage's black theme is on (pure black in dark mode
# only). The state is root's, in /data/local/tmp/kw (zz-kw-android.rc makes
# it 0700): look names the look applied, ui SystemUI's pid, start time and
# the look it started in.
#
#   look.sh first   a fresh data disk's first look (provision.sh), its
#                   settings before SystemUI and the launcher start, its icons
#                   once the user is unlocked: androidboot.kw_look's on the
#                   kernel command line, light or dark (the default), whose
#                   wallpaper is the default one (ro.config.wallpaper)
#   look.sh         the service kwlook (provision.sh starts it once the boot
#                   completed): checks the night mode every 20 s, at once on a
#                   USR1 (the page sends one after it sets the night mode),
#                   and applies the other look when it differs from the one
#                   applied; an idle check runs `cmd uimode night` and no
#                   other program
#
# On the lock screen the light look sets the clock's seed colour, and a
# SystemUI that started in the other look is restarted while the lock screen
# is on, for the date's colour. Each look applied logs `kwlook: LOOK set in
# N s` on the kernel log, a switch's once that restart is done too.
# KW_LOOK_ROOT, unset on the phone, is a folder the paths lie under (tools/test_look.py).

r=${KW_LOOK_ROOT:-}
k=$r/dev/kmsg
state=$r/data/local/tmp/kw/look
ui=$r/data/local/tmp/kw/ui
U=content://com.android.launcher3.grid_control
# The lock screen clock draws the palette's accent2_600 on a light wallpaper, too light under the lock screen's dim;
# the light look gives it this seed colour, kw-light.png's accent2_800 (tools/wallpaper.py: it changes with DAWN_*).
seed='{"seedColor":-13881534}'

# try SECS CMD...: CMD every 0.5 s until it runs with no error (once the service or provider it needs is up), SECS
# seconds at most (of uptime: the clock may be set meanwhile).
try() {
	end=$(($(cut -d. -f1 $r/proc/uptime) + $1))
	shift
	until o=$("$@" 2>&1) && ! echo "$o" | grep -q -i -E "error|exception|can't find service"; do
		[ "$(cut -d. -f1 $r/proc/uptime)" -lt $end ] || { echo "kwlook: $*: $(echo "$o" | head -n 1)" > $k; return 1; }
		sleep 0.5
	done
}

# LOOK's wallpaper, set by the service kwwall_LOOK (zz-kw-android.rc: kw-wallpaper.dex as uid 1000, the only uid the
# wallpaper service takes the "android" package from), which names LOOK in debug.kw.wallpaper once it is set, or
# "failed". Waits for that, 60 s at most: fails unless LOOK's is set.
wall() {
	setprop debug.kw.wallpaper ""
	start kwwall_$1
	n=0
	while [ -z "$(getprop debug.kw.wallpaper)" ] && [ $n -lt 60 ]; do sleep 1; n=$((n + 1)); done
	[ "$(getprop debug.kw.wallpaper)" = "$1" ]
}

# LOOK's colour style, from the wallpaper's colours: SystemUI makes the palette with it.
theme() {
	case $1 in light) s=TONAL_SPOT ;; *) s=EXPRESSIVE ;; esac
	settings put secure theme_customization_overlay_packages \
		"{\"android.theme.customization.color_source\":\"home_wallpaper\",\"android.theme.customization.theme_style\":\"$s\",\"android.theme.customization.color_index\":\"0\",\"_applied_timestamp\":$(date +%s)000}"
}

# LOOK's icons, through the launcher's grid_control provider: it answers once the user is unlocked (3 minutes at most),
# 30 s at most then, so that a launcher that keeps crashing (a boot with no GPU) holds nothing up.
icons() {
	case $1 in light) i=false ;; *) i=true ;; esac
	n=0
	while [ "$(getprop sys.user.0.ce_available)" != true ] && [ $n -lt 360 ]; do sleep 0.5; n=$((n + 1)); done
	try 30 content update --uri $U/icon_themed --bind boolean_value:b:$i &
	# Android 15's launcher has no grid_control shape setting: no shape step, its icons keep their own shape.
	wait
}

# LOOK's lock screen clock: the seed colour in the light look, none in the dark one; only while the clock face is
# none or look.sh's, so that a clock face the visitor chose stays.
clock() {
	c=$(settings get secure lock_screen_custom_clock_face)
	case "$c" in null | "" | "{}" | "$seed") ;; *) return ;; esac
	case $1 in
	light) [ "$c" = "$seed" ] || settings put secure lock_screen_custom_clock_face "$seed" ;;
	*) [ "$c" != "$seed" ] || settings delete secure lock_screen_custom_clock_face > /dev/null ;;
	esac
}

# A fresh data disk's first look: the settings at once (provision.sh has waited for the service), the night mode and
# Lineage's black theme once UiModeManager and its provider answer, all before SystemUI starts, so it starts in the
# look; then the launcher's icons, once its provider answers.
first() {
	t=$(date +%s)
	case "$(getprop ro.boot.kw_look)" in light) l=light m=no ;; *) l=dark m=yes ;; esac
	echo "kwlook: $l, the first look" > $k
	theme $l
	clock $l
	try 180 cmd uimode night $m
	try 180 content insert --uri content://lineagesettings/secure --bind name:s:berry_black_theme --bind value:s:1
	a=$(cut -d' ' -f1 $r/proc/uptime)
	icons $l
	echo $l > $state
	echo "kwlook: $l: its settings at $a s, its icons at $(cut -d' ' -f1 $r/proc/uptime) s after the boot" > $k
	echo "kwlook: $l set in $(($(date +%s) - t)) s" > $k
}

# Switches to LOOK: the wallpaper (its colours first, then the style SystemUI makes the palette with from them), the
# icons, the lock screen clock. A wallpaper that was not set leaves the look as it was.
look() {
	t=$(date +%s)
	echo "kwlook: $1" > $k
	wall $1 || { echo "kwlook: $1: the wallpaper was not set ($(getprop debug.kw.wallpaper)), again in 30 s" > $k; return 1; }
	sleep 6
	theme $1
	icons $1
	clock $1
	echo $1 > $state
}

# The look applied, in cur (shell builtins alone).
applied() {
	cur=
	{ read -r cur < $state; } 2>/dev/null
}

# PID's start time in st (/proc/PID/stat's field 22, clock ticks after the boot), by shell builtins alone.
started() {
	st=
	{ read -r st < $r/proc/$1/stat; } 2>/dev/null || return
	set -- ${st##*") "}
	st=
	[ $# -ge 20 ] || return
	shift 19
	st=$1
}

# SystemUI's pid and start time in id, empty when none runs: the first pid pidof names.
systemui() {
	set -- $(pidof com.android.systemui)
	id=
	if [ -n "$1" ] && started $1; then id="$1 $st"; fi
}

# Whether the SystemUI that ui names still runs, the same pid with the same start time (shell builtins alone).
same() {
	{ read -r p s l < $ui; } 2>/dev/null && started $p && [ "$st" = "$s" ]
}

# The lock screen's date takes its colour once, when SystemUI starts (dark on a light wallpaper, light on a dark one),
# and keeps it. With the lock screen on, a SystemUI that started in the other look is restarted once the new look's
# colours are applied. A SystemUI not seen before (a restart) started in the look applied.
lockdate() {
	systemui
	[ -n "$id" ] || return
	applied
	{ read -r p s l < $ui; } 2>/dev/null
	[ "$p $s" = "$id" ] || { echo "$id $cur" > $ui; return; }
	[ "$l" = "$cur" ] && return
	[ "$(locksettings get-disabled 2>/dev/null)" = false ] || return
	sleep 8
	echo "kwlook: SystemUI restarted for the lock screen's date" > $k
	kill $p
	was=$id n=0
	systemui
	while { [ -z "$id" ] || [ "$id" = "$was" ]; } && [ $n -lt 30 ]; do sleep 1; n=$((n + 1)); systemui; done
	echo "$id $cur" > $ui
}

[ "$1" != first ] || { first; exit; }
# SystemUI started before this service, in the look applied then.
systemui
[ -z "$id" ] || { applied; echo "$id $cur" > $ui; }
# Each round: the night mode; a look to apply, or lockdate once SystemUI is another; then 20 s, or less after a USR1.
trap "woke=1" USR1; while :; do
	case "$(cmd uimode night 2>/dev/null)" in
	*yes) m=dark ;;
	*no) m=light ;;
	*) m= ;;
	esac
	applied
	if [ -n "$m" ] && [ "$m" != "$cur" ]; then
		look $m || { sleep 30; continue; }
		lockdate
		echo "kwlook: $m set in $(($(date +%s) - t)) s" > $k
	elif ! same; then
		lockdate
	fi
	[ -n "$woke" ] || { sleep 20 & wait $! || kill $! 2>/dev/null; }; woke=
done
