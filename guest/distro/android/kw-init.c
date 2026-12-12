// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 Aditya Salunkhe
/*
 * kw-init: PID 1 of the android image (/usr/local/sbin/kw-init, static
 * aarch64 musl), which the base initramfs execs after pivot_root into the
 * overlay root. Android's /bin/sh is dynamic (its linker lives in an APEX
 * that only Android's init mounts), so this is C, not a script. It does what
 * LineageOS's first-stage init would have done that the later stages rely
 * on (the image's partitions are already one root, so there is no
 * first-stage mount), then execs /system/bin/init selinux_setup, which loads
 * the image's own policy and execs the second stage. A failed step prints
 * "kw-init: <step>: <strerror>" and exits.
 *
 *   kw-init --check   the base's check of the merged root (its /bin/sh
 *                     cannot run yet): 0 when /system/bin/init is there
 *   kw-init           /etc: the kw layer's hides Android's link to
 *                     /system/etc, so /system/etc is bound on it; /data:
 *                     with the data disk, /data/distros/KW_DISTRO/data (made
 *                     0771 system:system) is bound on /data; then the mounts
 *                     and folders of LineageOS's first stage, the root's
 *                     SELinux label, and Android's init
 */
#define _GNU_SOURCE
#include <errno.h>
#include <fcntl.h>
#include <sched.h>
#include <stdarg.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/mount.h>
#include <sys/stat.h>
#include <sys/xattr.h>
#include <unistd.h>

/* The release's data folder name (build.sh: -DKW_DISTRO="\"$ANDROID_DISTRO\"", 17's "android"). */
#ifndef KW_DISTRO
#error "KW_DISTRO, the data folder name as a string, is not defined"
#endif
#define DATA "/data/distros/" KW_DISTRO
#define ROOT_LABEL "u:object_r:rootfs:s0"

static void say(const char *fmt, ...)
{
	char buf[512];
	va_list ap;
	int n, fd;

	n = snprintf(buf, sizeof(buf), "kw-init: ");
	va_start(ap, fmt);
	n += vsnprintf(buf + n, sizeof(buf) - n - 1, fmt, ap);
	va_end(ap);
	if (n > (int)sizeof(buf) - 2)
		n = sizeof(buf) - 2;
	buf[n++] = '\n';
	fd = open("/dev/kmsg", O_WRONLY | O_CLOEXEC);
	if (fd >= 0) {
		write(fd, buf, n);
		close(fd);
	} else {
		write(2, buf, n);
	}
}

static void fail(const char *step)
{
	say("%s: %s", step, strerror(errno));
	exit(1);
}

static void must_mount(const char *src, const char *dst, const char *type, unsigned long flags, const char *data)
{
	char step[128];

	if (mount(src, dst, type, flags, data)) {
		snprintf(step, sizeof(step), "mount %s on %s", type ? type : src, dst);
		fail(step);
	}
}

static void must_mkdir(const char *p, mode_t m)
{
	char step[128];

	if (mkdir(p, m) && errno != EEXIST) {
		snprintf(step, sizeof(step), "mkdir %s", p);
		fail(step);
	}
}

static int same(const char *a, const char *b)
{
	struct stat x, y;

	return !stat(a, &x) && !stat(b, &y) && x.st_dev == y.st_dev && x.st_ino == y.st_ino;
}

static int mounted(const char *p)
{
	struct stat x, y;
	char parent[256];

	snprintf(parent, sizeof(parent), "%s/..", p);
	return !stat(p, &x) && !stat(parent, &y) && x.st_dev != y.st_dev;
}

int main(int argc, char **argv)
{
	struct stat st;

	if (argc > 1 && !strcmp(argv[1], "--check")) {
		if (access("/system/bin/init", X_OK)) {
			fprintf(stderr, "kw-init: no /system/bin/init\n");
			return 1;
		}
		return 0;
	}

	if (!same("/etc", "/system/etc"))
		must_mount("/system/etc", "/etc", NULL, MS_BIND, NULL);
	if (!stat(DATA, &st) && S_ISDIR(st.st_mode)) {
		if (!mkdir(DATA "/data", 0771)) {
			if (chown(DATA "/data", 1000, 1000))
				fail("chown " DATA "/data");
			if (chmod(DATA "/data", 0771))
				fail("chmod " DATA "/data");
		} else if (errno != EEXIST) {
			fail("mkdir " DATA "/data");
		}
		must_mount(DATA "/data", "/data", NULL, MS_BIND, NULL);
		say("bound " DATA "/data on /data");
	} else {
		say("no data disk: /data is the root overlay's");
	}

	/* What LineageOS's first stage (first_stage_init.cpp) sets up before second stage. */
	umask(0);
	must_mkdir("/dev/pts", 0755);
	must_mkdir("/dev/socket", 0755);
	must_mkdir("/dev/dm-user", 0755);
	if (!mounted("/dev/pts"))
		must_mount("devpts", "/dev/pts", "devpts", 0, NULL);
	if (!mounted("/sys/fs/selinux"))
		must_mount("selinuxfs", "/sys/fs/selinux", "selinuxfs", 0, NULL);
	must_mount("tmpfs", "/mnt", "tmpfs", MS_NOEXEC | MS_NOSUID | MS_NODEV, "mode=0755,uid=0,gid=1000");
	must_mkdir("/mnt/vendor", 0755);
	must_mkdir("/mnt/product", 0755);
	must_mount("tmpfs", "/debug_ramdisk", "tmpfs", MS_NOEXEC | MS_NOSUID | MS_NODEV, "mode=0755,uid=0,gid=0");
	must_mount("tmpfs", "/second_stage_resources", "tmpfs", MS_NOEXEC | MS_NOSUID | MS_NODEV, "mode=0755,uid=0,gid=0");

	/* The overlay root has no label of its own (the image's files have theirs). */
	if (setxattr("/", "security.selinux", ROOT_LABEL, sizeof(ROOT_LABEL), 0))
		fail("setxattr security.selinux on /");

	/*
	 * Linux 7.3 resets the root of PID 1's first fs_struct to nullfs when PID 1 stops sharing it
	 * (fs/fs_struct.c validate_fs_switch). Android init starts its property service thread, then
	 * unshares CLONE_NEWNS: that thread would lose / (no /sys/fs/selinux/access, every property
	 * check fails). Leaving the first fs_struct here makes init's own unshare a plain one.
	 */
	if (unshare(CLONE_FS))
		fail("unshare(CLONE_FS)");

	clearenv();
	setenv("PATH", "/product/bin:/apex/com.android.runtime/bin:/apex/com.android.art/bin:/system_ext/bin:/system/bin:/system/xbin:/odm/bin:/vendor/bin:/vendor/xbin", 1);
	say("exec /system/bin/init selinux_setup");
	execl("/system/bin/init", "/system/bin/init", "selinux_setup", (char *)NULL);
	fail("exec /system/bin/init selinux_setup");
	return 127;
}
