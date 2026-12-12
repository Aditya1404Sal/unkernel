# SPDX-License-Identifier: GPL-2.0-or-later
# Copyright (C) 2026 Aditya Salunkhe
# look.sh's loop (the service kwlook) in /bin/sh (and dash, when there is one) on a folder of its own (KW_LOOK_ROOT),
# with stand-ins on PATH, the only programs it finds, that log their calls: an idle round runs `cmd uimode night`
# alone and waits 20 s, which a USR1 cuts short; a changed night mode applies the other look and logs its line; a
# restarted SystemUI is looked up once. Each test runs the common look.sh and Android 15's copy, which differs only
# in leaving out the icon shape.
#
#   python3 -I guest/distro/android/tools/test_look.py
import os
import re
import shutil
import signal
import subprocess
import tempfile
import time
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
LOOK = os.path.normpath(os.path.join(HERE, "..", "rootfs", "usr", "lib", "kw-android", "look.sh"))
LOOK_15 = os.path.normpath(os.path.join(HERE, "..", "versions", "15", "rootfs", "usr", "lib", "kw-android", "look.sh"))
COPIES = [("common", LOOK), ("15", LOOK_15)]
GRID = "content update --uri content://com.android.launcher3.grid_control"
SHELLS = [s for s in ("/bin/sh", "/bin/dash") if os.path.exists(s)]
REAL = {n: shutil.which(n) for n in ("cat", "cut", "date", "grep", "head", "mkdir", "rm", "sed", "sleep")}
IDLE = ["cmd uimode night", "sleep 20"]
RUNS = [(sh, name, script) for sh in SHELLS for name, script in COPIES]


def stat(pid, start):
    """A /proc/PID/stat line whose field 22 (the start time) is `start`."""
    return f"{pid} (ndroid.systemui) " + " ".join(["S"] + ["1"] * 18 + [str(start)] + ["0"] * 30) + "\n"


class Guest:
    """look.sh run as the service runs it, on a folder: /dev/kmsg a FIFO the test drains, the state in
    /data/local/tmp/kw, /proc with SystemUI's stat; Android's programs as stand-ins (`night`: what `cmd uimode night`
    answers; the lock screen is off, so SystemUI is never killed). `sleep`: fake (the 20 s wait returns at once, and
    blocks for good at the `rounds`-th), scaled (N s take N/100 s, the same block) or real."""

    def __init__(self, test, shell, night, look="light", sleep="fake", rounds=3, restart_at=0, script=LOOK):
        d = self.dir = tempfile.mkdtemp(prefix="look-")
        test.addCleanup(shutil.rmtree, d, True)
        self.root, self.log = f"{d}/root", f"{d}/calls.log"
        b, props = f"{d}/bin", f"{d}/props"
        for p in (b, props, f"{self.root}/dev", f"{self.root}/data/local/tmp/kw", f"{self.root}/proc/4242"):
            os.makedirs(p)
        self.write(f"{self.root}/data/local/tmp/kw/look", f"{look}\n")
        self.write(f"{self.root}/proc/4242/stat", stat(4242, 777))
        self.write(f"{self.root}/proc/uptime", "100.50 300.00\n")
        self.write(f"{d}/night", f"{night}\n")
        self.write(f"{d}/systemui.pid", "4242\n")
        self.write(f"{props}/sys.user.0.ce_available", "true\n")
        open(self.log, "w").close()
        R = REAL

        def tool(name, body):
            self.write(f"{b}/{name}", f'#!/bin/sh\necho "{name} $*" >> "{self.log}"\n{body}\n')
            os.chmod(f"{b}/{name}", 0o755)

        # cmd: the night mode; at its `restart_at`-th call SystemUI restarts (pid 5151, another start time).
        tool("cmd", f"""n=$({R['grep']} -c '^cmd uimode night$' "{self.log}")
if [ {restart_at} -gt 0 ] && [ "$n" = {restart_at} ]; then
	{R['rm']} -r "{self.root}/proc/4242"; {R['mkdir']} "{self.root}/proc/5151"
	printf '%s' '{stat(5151, 888)}' > "{self.root}/proc/5151/stat"; echo 5151 > "{d}/systemui.pid"
fi
[ "$*" = "uimode night" ] && echo "Night mode: $({R['cat']} "{d}/night")"
exit 0""")
        tool("pidof", f'[ "$1" = com.android.systemui ] && {R["cat"]} "{d}/systemui.pid"; exit 0')
        tool("getprop", f'{R["cat"]} "{props}/$1" 2>/dev/null; exit 0')
        tool("setprop", f'echo "$2" > "{props}/$1"')
        tool("start", f'case $1 in kwwall_*) echo "${{1#kwwall_}}" > "{props}/debug.kw.wallpaper" ;; esac')
        tool("settings", '[ "$1" = get ] && echo null; exit 0')
        tool("content", "exit 0")
        tool("locksettings", '[ "$1" = get-disabled ] && echo true; exit 0')
        for name in ("cat", "cut", "date", "grep", "head", "sed"):
            tool(name, f'exec {R[name]} "$@"')
        tool("sleep", f"""case {sleep} in real) exec {R['sleep']} "$@" ;; esac
if [ "$1" = 20 ] && [ "$({R['grep']} -c '^sleep 20$' "{self.log}")" -ge {rounds} ]; then exec {R['sleep']} 600; fi
case {sleep} in scaled) exec {R['sleep']} "$(($1 / 100)).$(printf %02d $(($1 % 100)))" ;; esac
exit 0""")

        kmsg = f"{self.root}/dev/kmsg"
        os.mkfifo(kmsg)
        self.kfd = os.open(kmsg, os.O_RDWR | os.O_NONBLOCK)
        test.addCleanup(os.close, self.kfd)
        self.lines, self.buf = [], b""
        self.out = open(f"{d}/out", "w")
        test.addCleanup(self.out.close)
        env = {"PATH": b, "KW_LOOK_ROOT": self.root}
        self.p = subprocess.Popen([shell, script], env=env, stdin=subprocess.DEVNULL, stdout=self.out,
                                  stderr=subprocess.STDOUT, start_new_session=True)
        test.addCleanup(self.stop)

    @staticmethod
    def write(path, text):
        with open(path, "w") as f:
            f.write(text)

    def stop(self):
        try:
            os.killpg(self.p.pid, signal.SIGKILL)
        except ProcessLookupError:
            pass
        self.p.wait()

    def calls(self):
        with open(self.log) as f:
            return f.read().splitlines()

    def kmsg(self):
        while True:
            try:
                b = os.read(self.kfd, 65536)
            except BlockingIOError:
                break
            if not b:
                break
            self.buf += b
        *done, self.buf = self.buf.split(b"\n")
        self.lines += [x.decode() for x in done]
        return self.lines

    def said(self):
        """What the shell wrote to stdout and stderr (nothing: every program it ran is here)."""
        with open(f"{self.dir}/out") as f:
            return f.read()

    def state(self, name):
        with open(f"{self.root}/data/local/tmp/kw/{name}") as f:
            return f.read()

    @staticmethod
    def until(ok, secs=30.0):
        end = time.monotonic() + secs
        while not ok() and time.monotonic() < end:
            time.sleep(0.01)
        return ok()


class Look(unittest.TestCase):
    def test_an_idle_round_runs_cmd_uimode_night_and_nothing_else(self):
        for sh, name, script in RUNS:
            with self.subTest(sh=sh, copy=name):
                g = Guest(self, sh, night="no", script=script)
                self.assertTrue(g.until(lambda: g.calls().count("sleep 20") == 3), g.calls())
                # its start looks SystemUI up; then each round asks for the night mode and waits
                self.assertEqual(g.calls(), ["pidof com.android.systemui"] + IDLE * 3)
                self.assertEqual(g.state("ui"), "4242 777 light\n")
                self.assertEqual((g.kmsg(), g.said()), ([], ""))

    def test_usr1_ends_the_wait_within_1_s(self):
        for sh, name, script in RUNS:
            with self.subTest(sh=sh, copy=name):
                g = Guest(self, sh, night="no", sleep="real", script=script)
                self.assertTrue(g.until(lambda: g.calls().count("sleep 20") == 1), g.calls())
                time.sleep(0.3)                 # in its wait
                t0 = time.monotonic()
                os.kill(g.p.pid, signal.SIGUSR1)
                self.assertTrue(g.until(lambda: g.calls().count("cmd uimode night") == 2, 3), g.calls())
                self.assertLess(time.monotonic() - t0, 1.0)
                self.assertTrue(g.until(lambda: g.calls().count("sleep 20") == 2, 3), "the next round waits again")
                self.assertIsNone(g.p.poll(), "the trap keeps the loop")
                self.assertEqual(g.calls(), ["pidof com.android.systemui"] + IDLE * 2)
                self.assertEqual(g.said(), "")

    def test_a_changed_night_mode_applies_the_other_look_and_logs_kwlook_dark_set_in_n_s(self):
        for sh, name, script in RUNS:
            with self.subTest(sh=sh, copy=name):
                g = Guest(self, sh, night="yes", rounds=2, script=script)
                self.assertTrue(g.until(lambda: g.calls().count("sleep 20") == 2), g.calls())
                k = g.kmsg()
                self.assertEqual(len(k), 2, k)
                self.assertEqual(k[0], "kwlook: dark")
                self.assertRegex(k[1], r"^kwlook: dark set in \d+ s$")
                self.assertEqual(g.state("look"), "dark\n")
                c = g.calls()
                first = c.index("sleep 20")
                for want in ("start kwwall_dark", "sleep 6", "locksettings get-disabled",
                             f"{GRID}/icon_themed --bind boolean_value:b:true"):
                    self.assertIn(want, c[:first])
                shapes = [x for x in c if x.startswith(f"{GRID}/shape ")]
                # 15's launcher has no shape setting: its copy never sets one
                self.assertEqual(shapes, [f"{GRID}/shape --bind shape_key:s:circle"] if name == "common" else [])
                theme = r'settings put secure theme_customization_overlay_packages \{.*"EXPRESSIVE".*\}'
                self.assertTrue(any(re.fullmatch(theme, x) for x in c[:first]), c[:first])
                # SystemUI started in the light look; with no lock screen it stays; the next round is idle
                self.assertEqual(g.state("ui"), "4242 777 light\n")
                self.assertEqual(c[first + 1:], IDLE)
                self.assertEqual(g.said(), "")

    def test_three_idle_rounds_wait_60_s_in_all(self):
        for sh, name, script in RUNS:
            with self.subTest(sh=sh, copy=name):
                t0 = time.monotonic()
                g = Guest(self, sh, night="no", sleep="scaled", rounds=4, script=script)
                self.assertTrue(g.until(lambda: g.calls().count("cmd uimode night") == 4), g.calls())
                took = time.monotonic() - t0
                waits = [int(x.split()[1]) for x in g.calls() if x.startswith("sleep ")][:3]
                self.assertEqual(waits, [20, 20, 20])
                self.assertEqual(sum(waits), 60)
                self.assertGreaterEqual(took, 0.6, "the loop waits for each sleep (scaled 1:100)")

    def test_a_restarted_systemui_is_looked_up_once(self):
        for sh, name, script in RUNS:
            with self.subTest(sh=sh, copy=name):
                g = Guest(self, sh, night="no", rounds=3, restart_at=2, script=script)
                self.assertTrue(g.until(lambda: g.calls().count("sleep 20") == 3), g.calls())
                self.assertEqual(g.calls(), ["pidof com.android.systemui", "cmd uimode night", "sleep 20",
                                             "cmd uimode night", "pidof com.android.systemui", "sleep 20"] + IDLE)
                self.assertEqual(g.state("ui"), "5151 888 light\n")
                self.assertEqual((g.kmsg(), g.said()), ([], ""))

    def test_15s_copy_differs_from_the_common_one_only_in_the_shape_lines(self):
        with open(LOOK) as f:
            common = f.read().splitlines()
        with open(LOOK_15) as f:
            v15 = f.read().splitlines()
        # one comment line says why; the rest is the common one without its shape update and shape choices
        added = [l for l in v15 if l not in common]
        self.assertEqual(len([l for l in added if l.lstrip().startswith("#")]), 1, added)
        why = next(l for l in added if l.lstrip().startswith("#"))
        want = [re.sub(r" shape=[a-z]+", "", l) for l in common if "$U/shape" not in l]
        self.assertNotEqual(want, common)
        self.assertEqual([l for l in v15 if l != why], want)
        self.assertEqual([l for l in v15 if "shape" in l and not l.lstrip().startswith("#")], [])


if __name__ == "__main__":
    unittest.main()
