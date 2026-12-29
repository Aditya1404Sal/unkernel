// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// Unit tests for the files portal's guest side (src/android-files.ts) without a kernel: the names a file lands under
// (downloadName), the in script (IN_SH) run in this machine's /bin/sh (bash in POSIX mode on a Mac) and /bin/dash
// where there is one, the passwd step's script with its paths moved into a temp folder, the folders script
// (FOLDERS_SH) in /bin/sh, and sendFile, listShared, listFolders, readShared and openDownloads against a fake machine
// that records each exec and spawn with its user.
// What only the phone's mksh, toybox and FUSE can prove (the `true` claim under mksh, toybox's stat -c %s, the bind,
// INDEX's zygote64 environment, find's -printf) needs a run on a phone.
//
//   node --test web/test/android-files.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { KernelHandle } from "../../js/core/instance.ts";
import type { ExecResult, PtyEnd } from "../../js/core/tty.ts";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
	Cancelled, FILES_MARGIN, FILES_PASSWD_SH, FILES_USER, FOLDERS_SH, IN_SH, INDEX_SH, LIST_MAX, LIST_SH, OPEN_WAIT_MS, SHARED_ROOT, TAB_DIR, TooBigToRead, downloadName,
	ensureFilesUser, indexed, indexing, listFolders, listShared, openDownloads, readShared, relParts, sendFile, type SharedFile,
} from "../src/android-files.ts";
import { FILE_GONE, FILES_TABS, filesShort, filesTaken, folderLine } from "../src/wasmdroid-text.ts";
import { ZIP_MAX_ENTRIES } from "../src/zip-write.ts";
import { loadTsx } from "./load-tsx.ts";

const enc = (s: string) => new TextEncoder().encode(s);
const DOWNLOAD = `${SHARED_ROOT}/Download`;
const TEMP = ".wasmdroid-in.t1";

test("constants: the files user (shell, never root), the shared root, each tab's folder, the margin and the list's length", () => {
	assert.equal(FILES_USER, 2000);
	assert.notEqual(FILES_USER, 0);
	assert.equal(SHARED_ROOT, "/storage/emulated/0");
	assert.deepEqual(TAB_DIR, { Download: "Download", Camera: "DCIM/Camera", Pictures: "Pictures", Documents: "Documents", Music: "Music", Movies: "Movies" });
	assert.deepEqual(Object.keys(TAB_DIR), [...FILES_TABS]);
	assert.equal(FILES_MARGIN, 268435456);
	assert.equal(LIST_MAX, 500);
	assert.equal(ZIP_MAX_ENTRIES, 0xfffe, "one below the zip64 marker");
});

test("downloadName: guestName's rules, then FAT's bad characters as _", () => {
	assert.equal(downloadName("a:b?.pdf"), "a_b_.pdf");
	assert.equal(downloadName('x"*<>|\\.txt'), "x______.txt");
	assert.equal(downloadName("photo 🌅.jpg"), "photo 🌅.jpg");
	assert.ok(enc(downloadName("é".repeat(125) + ".pdf")).length <= 200 && downloadName("é".repeat(125) + ".pdf").endsWith(".pdf"));
	assert.equal(downloadName(""), "file");
	assert.equal(downloadName("a/b\nc.txt"), "a_b_c.txt", "guestName's separators and control characters");
});

test("relParts: the base name and the sub-path above it", () => {
	assert.deepEqual(relParts("shot.png"), { name: "shot.png", sub: "" });
	assert.deepEqual(relParts("Screenshots/shot.png"), { name: "shot.png", sub: "Screenshots" });
	assert.deepEqual(relParts("a/b/c/l3.txt"), { name: "l3.txt", sub: "a/b/c" });
});

// ---- IN_SH under this machine's shells ----

const SHELLS = ["/bin/sh", "/bin/dash"].filter((s) => existsSync(s));

/** This machine's `stat` for a file's size: BSD's on a Mac, GNU's elsewhere. */
const HOST_SIZE = process.platform === "darwin" ? "command -p stat -f %z" : "command -p stat -c %s";

/**
 * IN_SH in a temp folder under `sh`, with toybox's `stat -c %s FILE` on PATH (each call's FILE logged: `stats`); each
 * command in `failing` is one on PATH that says why on stderr and exits 1.
 */
function inShell(sh: string, failing: Record<string, string> = {}) {
	const dir = mkdtempSync(join(tmpdir(), "files-in-"));
	const bin = mkdtempSync(join(tmpdir(), "files-bin-"));
	const log = join(bin, "stat.log");
	writeFileSync(join(bin, "stat"), `#!/bin/sh\n[ "$#:$1:$2" = "3:-c:%s" ] || { echo "stat: not toybox's -c %s FILE: $*" >&2; exit 1; }\necho "$3" >> '${log}'\n${HOST_SIZE} "$3"\n`, { mode: 0o755 });
	for (const [cmd, why] of Object.entries(failing)) writeFileSync(join(bin, cmd), `#!/bin/sh\necho '${cmd}: ${why}' >&2\nexit 1\n`, { mode: 0o755 });
	const env = { ...process.env, PATH: `${bin}:${process.env.PATH}` };
	const run = (name: string, input: Uint8Array = enc(`bytes of ${name}`), size = input.length, temp = TEMP) =>
		spawnSync(sh, ["-c", IN_SH, "sh", name, String(size), dir, temp], { input, encoding: "utf8", env });
	const stats = () => (existsSync(log) ? readFileSync(log, "utf8").split("\n").filter(Boolean) : []);
	return { dir, run, stats, done: () => [dir, bin].forEach((d) => rmSync(d, { recursive: true, force: true })) };
}
const temps = (dir: string) => readdirSync(dir).filter((n) => n.startsWith(".wasmdroid-in."));

for (const sh of SHELLS) {
	test(`IN_SH under ${sh}: the name, then ' (1)', ' (2)', a folder's and a link's name skipped, no temp left`, () => {
		const t = inShell(sh);
		try {
			const name = (n: string) => {
				const r = t.run(n);
				assert.equal(r.status, 0, r.stderr);
				return r.stdout;
			};
			assert.equal(name("trip-notes.pdf"), "trip-notes.pdf");
			assert.equal(name("trip-notes.pdf"), "trip-notes (1).pdf");
			assert.equal(name("trip-notes.pdf"), "trip-notes (2).pdf");
			mkdirSync(join(t.dir, "song.mp3"));
			assert.equal(name("song.mp3"), "song (1).mp3");
			symlinkSync("nowhere", join(t.dir, "x.txt"));
			assert.equal(name("x.txt"), "x (1).txt");
			assert.ok(!existsSync(join(t.dir, "nowhere")), "the dangling link's target was not made");
			name("archive.tar.gz");
			assert.equal(name("archive.tar.gz"), "archive.tar (1).gz");
			name(".bashrc");
			assert.equal(name(".bashrc"), ".bashrc (1)");
			name("README");
			assert.equal(name("README"), "README (1)");
			assert.equal(name("-n.txt"), "-n.txt", "a name that looks like an option");
			assert.deepEqual(temps(t.dir), []);
			for (const n of ["trip-notes.pdf", "trip-notes (1).pdf", "trip-notes (2).pdf", "song (1).mp3", "x (1).txt", "archive.tar (1).gz", ".bashrc (1)", "README (1)", "-n.txt"]) {
				assert.equal(readFileSync(join(t.dir, n), "utf8"), `bytes of ${n.replace(/ \(\d+\)/, "")}`, n);
			}
		} finally {
			t.done();
		}
	});

	test(`IN_SH under ${sh}: a short stream leaves nothing: exit 1, 'short 3' (the bytes it got), no temp, no claimed name`, () => {
		const t = inShell(sh);
		try {
			const r = t.run("short.bin", enc("abc"), 10);
			assert.equal(r.status, 1);
			assert.equal(r.stdout, "");
			assert.equal(r.stderr.trim(), "short 3");
			assert.deepEqual(readdirSync(t.dir), []);
		} finally {
			t.done();
		}
	});

	test(`IN_SH under ${sh}: the landed size is the temp's stat, never a read back (a wc that fails changes nothing)`, () => {
		const t = inShell(sh, { wc: "must not read the file back" });
		try {
			const bytes = new Uint8Array(1 << 20).fill(9);
			const r = t.run("big.bin", bytes);
			assert.equal(r.status, 0, r.stderr);
			assert.equal(r.stdout, "big.bin");
			assert.equal(readFileSync(join(t.dir, "big.bin")).length, bytes.length);
			assert.deepEqual(t.stats(), [`./${TEMP}`], "one stat, of the temp");
			const s = t.run("short.bin", enc("abc"), 10);
			assert.equal(s.status, 1);
			assert.equal(s.stderr.trim(), "short 3");
			assert.deepEqual(temps(t.dir), []);
		} finally {
			t.done();
		}
	});

	test(`IN_SH under ${sh}: a temp name already there (a link to a file outside, or a dangling link) stops it; the outside file is unchanged and nothing is created`, () => {
		const t = inShell(sh);
		const outside = mkdtempSync(join(tmpdir(), "files-out-"));
		try {
			const target = join(outside, "secret.txt");
			writeFileSync(target, "keep");
			symlinkSync(target, join(t.dir, TEMP));
			const r = t.run("a.txt", enc("new bytes"));
			assert.equal(r.status, 1);
			assert.equal(r.stdout, "");
			assert.match(r.stderr, /exist/i);
			assert.equal(readFileSync(target, "utf8"), "keep");
			assert.deepEqual(readdirSync(t.dir), [TEMP], "only the planted link");
			rmSync(join(t.dir, TEMP));
			symlinkSync(join(outside, "made.txt"), join(t.dir, TEMP));
			const d = t.run("a.txt", enc("new bytes"));
			assert.equal(d.status, 1);
			assert.ok(!existsSync(join(outside, "made.txt")), "the dangling link's target was not made");
			assert.deepEqual(readdirSync(t.dir), [TEMP]);
		} finally {
			t.done();
			rmSync(outside, { recursive: true, force: true });
		}
	});

	test(`IN_SH under ${sh}: a write, a stat or a move that fails leaves the tool's words, exit 1, no temp and no claimed name`, () => {
		for (const [cmd, why] of [["cat", "xwrite: No space left on device"], ["stat", "Input/output error"], ["mv", "Operation not permitted"]] as const) {
			const t = inShell(sh, { [cmd]: why });
			try {
				const r = t.run("a.txt");
				assert.equal(r.status, 1, cmd);
				assert.equal(r.stdout, "");
				assert.equal(r.stderr.trim(), `${cmd}: ${why}`);
				assert.deepEqual(readdirSync(t.dir), [], cmd);
			} finally {
				t.done();
			}
		}
	});

	test(`IN_SH under ${sh}: the name and its 999 copies taken: exit 1, nothing claimed, no temp`, () => {
		const t = inShell(sh);
		try {
			writeFileSync(join(t.dir, "a.txt"), "");
			for (let i = 1; i <= 999; i++) writeFileSync(join(t.dir, `a (${i}).txt`), "");
			const r = t.run("a.txt");
			assert.equal(r.status, 1);
			assert.equal(r.stderr.trim(), "taken");
			assert.equal(readdirSync(t.dir).length, 1000);
			assert.deepEqual(temps(t.dir), []);
		} finally {
			t.done();
		}
	});

	test(`IN_SH under ${sh}: a folder it cannot write leaves the shell's own words and exit 1`, () => {
		const t = inShell(sh);
		try {
			chmodSync(t.dir, 0o555);
			const r = t.run("a.txt");
			assert.equal(r.status, 1);
			assert.match(r.stderr, /denied/i);
		} finally {
			chmodSync(t.dir, 0o755);
			t.done();
		}
	});
}

for (const sh of SHELLS) {
	test(`FILES_PASSWD_SH under ${sh} (its paths moved into a temp folder, mount faked): the image's entries and the shell entry, bound once, then nothing`, () => {
		const shell = "shell:x:2000:2000:shell:/data/local/tmp:/system/bin/sh\n";
		// Today's image has an empty /etc/passwd; a later one may have entries, which the bind keeps.
		for (const image of ["", "root:x:0:0:root:/:/system/bin/sh\nsystem:x:1000:1000::/:/system/bin/false\n"]) {
			const root = mkdtempSync(join(tmpdir(), "files-passwd-"));
			try {
				const bin = join(root, "bin");
				mkdirSync(bin);
				// The fake mount records its arguments and copies the file over the target (a bind's view).
				writeFileSync(join(bin, "mount"), `#!/bin/sh\necho "$@" >> "${root}/mounts"\ncp "$2" "$3"\n`, { mode: 0o755 });
				writeFileSync(join(root, "passwd"), image);
				const script = FILES_PASSWD_SH.replaceAll("/etc/passwd", `${root}/passwd`).replaceAll("/data/local/kw", `${root}/kw`);
				assert.ok(!script.includes("/data/local/kw"), "every staged path moved");
				const env = { ...process.env, PATH: `${bin}:${process.env.PATH}` };
				for (let i = 0; i < 2; i++) assert.equal(spawnSync(sh, ["-c", script], { env, encoding: "utf8" }).status, 0);
				assert.equal(readFileSync(join(root, "kw/passwd"), "utf8"), image + shell);
				assert.equal(readFileSync(join(root, "passwd"), "utf8"), image + shell);
				assert.deepEqual(readFileSync(join(root, "mounts"), "utf8").trim().split("\n"), [`--bind ${root}/kw/passwd ${root}/passwd`]);
			} finally {
				rmSync(root, { recursive: true, force: true });
			}
		}
	});
}

test("FILES_PASSWD_SH word for word: staged in root's /data/local (shell's /data/local/tmp could hold a planted link), the image's entries kept", () => {
	assert.equal(FILES_PASSWD_SH, String.raw`grep -q '^shell:x:2000:' /etc/passwd || { mkdir -p -m 700 /data/local/kw && { cat /etc/passwd; printf 'shell:x:2000:2000:shell:/data/local/tmp:/system/bin/sh\n'; } > /data/local/kw/passwd && chmod 644 /data/local/kw/passwd && mount --bind /data/local/kw/passwd /etc/passwd; }`);
});

for (const sh of SHELLS) {
	test(`INDEX_SH under ${sh} (/proc moved into a temp folder; pidof, stat and content faked): the one zygote64 under init and owned by root gives the environment, and content takes the shell's place`, () => {
		const root = mkdtempSync(join(tmpdir(), "files-index-"));
		try {
			const bin = join(root, "bin");
			mkdirSync(bin);
			// pid: [owner, parent, environment]. 100 is zygote64; 200 a child it has just forked; 300 an app that named itself
			// zygote64; 500 an app's orphan (init took it) that did the same.
			const procs: Record<number, [number, number, string]> = {
				100: [0, 1, "/z100"], 200: [0, 100, "/z200"], 300: [10085, 100, "/z300"], 400: [0, 1, "/z400"], 500: [10085, 1, "/z500"],
			};
			for (const [pid, [uid, ppid, boot]] of Object.entries(procs)) {
				mkdirSync(join(root, "proc", pid), { recursive: true });
				writeFileSync(join(root, "proc", pid, "uid"), `${uid}\n`);
				writeFileSync(join(root, "proc", pid, "status"), `Name:\tzygote64\nState:\tS (sleeping)\nTgid:\t${pid}\nPid:\t${pid}\nPPid:\t${ppid}\nTracerPid:\t0\n`);
				writeFileSync(join(root, "proc", pid, "environ"), `ANDROID_ROOT=/system\0BOOTCLASSPATH=${boot}\0`);
			}
			writeFileSync(join(bin, "stat"), `#!/bin/sh\n[ "$1 $2" = "-c %u" ] && cat "$3/uid"\n`, { mode: 0o755 });
			writeFileSync(join(bin, "content"), `#!/bin/sh\necho "Result: Bundle[{}] boot=$BOOTCLASSPATH ppid=$PPID args=$*"\n`, { mode: 0o755 });
			// A line after the script: with exec it never runs (sh and dash would exec a last command by themselves).
			const script = `${INDEX_SH.replaceAll("/proc/", `${root}/proc/`)}\necho after >&2`;
			const run = (pids: string) => {
				writeFileSync(join(bin, "pidof"), `#!/bin/sh\n[ "$1" = zygote64 ] && echo '${pids}'\n`, { mode: 0o755 });
				return spawnSync(sh, ["-c", script, "sh", `${DOWNLOAD}/a b.txt`], { env: { ...process.env, PATH: `${bin}:${process.env.PATH}` }, encoding: "utf8" });
			};
			// The child, the app and a pid gone since pidof are passed over; with exec, content's parent is this test's process.
			const ok = run("999 500 300 200 100");
			assert.equal(ok.status, 0, ok.stderr);
			assert.equal(ok.stdout.trim(), `Result: Bundle[{}] boot=/z100 ppid=${process.pid} args=call --uri content://media --method scan_file --arg ${DOWNLOAD}/a b.txt`);
			assert.equal(ok.stderr, "", "content took the shell's place");
			for (const [pids, why] of [["100 400", "more than one zygote64 under init: 100 400"], ["500 300 200", "no zygote64 under init"], ["", "no zygote64 under init"]]) {
				const r = run(pids!);
				assert.equal(r.status, 1, pids);
				assert.equal(r.stdout, "", `${pids}: content did not run`);
				assert.equal(r.stderr.trim(), why);
			}
		} finally {
			rmSync(root, { recursive: true, force: true });
		}
	});
}

// ---- a fake machine ----

const done = (stdout: string, exitCode = 0, stderr = ""): Promise<ExecResult> => Promise.resolve({ stdout, stderr, exitCode, signal: null });
const epipe = () => Object.assign(new Error("write EPIPE"), { code: "EPIPE" });

interface Call { cmd: string; args: string[]; user: string | number | undefined }
interface Spawned extends Call { got: Uint8Array[]; kills: string[]; closed: boolean; stdinDone: boolean; made: number }
interface Fake {
	/** IN_SH's answer once its stdin ended (default: as the script, the name or 'got N of SIZE bytes'); `hold`: its stdin never takes a chunk. */
	inSh?: { hold?: boolean; answer?: (got: number, args: string[]) => { out?: string; err?: string; code?: number }; tail?: Promise<void> };
	/** An exec's answer, else the default. */
	exec?: (c: Call) => Promise<ExecResult> | undefined;
	/** cat's bytes (readPaths' single file); `hold`: it never ends; `total`: that many bytes in 64 KiB chunks, made as read, until killed. */
	cat?: { bytes?: Uint8Array; hold?: boolean; total?: number };
}

/** A machine whose exec and spawn record each call with its user and answer as a running phone did. */
function machine(o: Fake = {}) {
	const execs: Call[] = [];
	const spawns: Spawned[] = [];
	const stream = (text: Promise<string | Uint8Array>) => new ReadableStream<Uint8Array>({
		async start(c) {
			const t = await text;
			const b = typeof t === "string" ? enc(t) : t;
			if (b.length) c.enqueue(b);
			c.close();
		},
	});
	const vm = {
		exec: (cmd: string, args: string[], opts: { user?: string | number } = {}) => {
			const c: Call = { cmd, args, user: opts.user };
			execs.push(c);
			const over = o.exec?.(c);
			if (over) return over;
			if (cmd === "/system/bin/sh" && args[1] === FILES_PASSWD_SH) return done("");
			if (cmd === "/system/bin/sh" && args[1] === INDEX_SH) return done("Result: Bundle[{android.intent.extra.STREAM=content://media/external_primary/file/42}]\n");
			if (cmd === "rm" || cmd === "test") return done("");
			if (cmd === "am") return done("Starting: Intent { act=android.intent.action.VIEW_DOWNLOADS }\n");
			return done("", 1, `no ${cmd} ${args.join(" ")}`);
		},
		spawn: (cmd: string, args: string[], opts: { user?: string | number }) => {
			const s: Spawned = { cmd, args, user: opts.user, got: [], kills: [], closed: false, stdinDone: false, made: 0 };
			spawns.push(s);
			let finish!: (r: { out: string | Uint8Array; err: string; end: PtyEnd }) => void;
			const finished = new Promise<{ out: string | Uint8Array; err: string; end: PtyEnd }>((r) => { finish = r; });
			let ended = false;
			const end = (r: { out: string | Uint8Array; err: string; end: PtyEnd }) => {
				if (!ended) finish(r);
				ended = true;
			};
			const held: Array<(e: Error) => void> = [];
			const sub = {
				stdout: stream(finished.then((r) => r.out)),
				stderr: stream(finished.then((r) => r.err)),
				ended: finished.then((r) => r.end),
				kill: (sig: string) => void s.kills.push(sig),
				close: async () => {
					s.closed = true;
					end({ out: "", err: "", end: { type: "closed" } });
					for (const h of held) h(epipe());
				},
				stdin: new WritableStream<Uint8Array>(),
			};
			if (cmd === "/system/bin/sh" && args[1] === IN_SH) {
				// `tail`: the script's stat, claim, mv and exit, and its answer's way back, after stdin ended.
				const script = () => {
					s.stdinDone = true;
					const got = s.got.reduce((n, c) => n + c.length, 0);
					const a = o.inSh?.answer?.(got, args) ?? (String(got) === args[4] ? { out: args[3] } : { err: `short ${got}\n`, code: 1 });
					const answer = () => end({ out: a.out ?? "", err: a.err ?? "", end: { type: "exit", code: a.code ?? 0 } });
					if (o.inSh?.tail) void o.inSh.tail.then(answer);
					else answer();
				};
				sub.stdin = new WritableStream<Uint8Array>({
					write: (c) => {
						if (ended) throw epipe();
						if (o.inSh?.hold) return new Promise<void>((_, reject) => held.push(reject));
						s.got.push(c);
					},
					close: script,
					abort: script,
				});
			} else if (cmd === "cat") {
				const total = o.cat?.total;
				if (o.cat?.hold) {
					sub.stdout = new ReadableStream<Uint8Array>({ start(c) { c.enqueue(enc("partial")); void finished.then(() => c.close()); } });
				} else if (total !== undefined) {
					sub.stdout = new ReadableStream<Uint8Array>({
						pull(c) {
							if (s.closed || s.made >= total) {
								c.close();
								end({ out: "", err: "", end: { type: "exit", code: 0 } });
								return;
							}
							const n = Math.min(65536, total - s.made);
							s.made += n;
							c.enqueue(new Uint8Array(n));
						},
					}, { highWaterMark: 0 });
				} else end({ out: o.cat?.bytes ?? enc("the file's bytes"), err: "", end: { type: "exit", code: 0 } });
			} else if (cmd === "tar") {
				end({ out: "", err: "tar: ./gone.jpg: No such file or directory\n", end: { type: "exit", code: 1 } });
			} else end({ out: "", err: `no ${cmd}`, end: { type: "exit", code: 127 } });
			return Promise.resolve(sub);
		},
	};
	return { vm: vm as unknown as KernelHandle, execs, spawns };
}

const bytesFile = (n: number, name: string) => new File([new Uint8Array(n).fill(7)], name);
const send = (vm: KernelHandle, f: File, more: Partial<Parameters<typeof sendFile>[2]> = {}) =>
	sendFile(vm, f, { temp: TEMP, onBytes: () => {}, signal: new AbortController().signal, ...more });
async function waitFor(cond: () => boolean, what: string) {
	for (let i = 0; i < 400; i++) {
		if (cond()) return;
		await new Promise((r) => setTimeout(r, 5));
	}
	assert.fail(`timed out after 2 s waiting for ${what}`);
}
/** Lets the fake machine's promises and streams run under mocked timers (setImmediate is not mocked). */
const settle = async () => {
	for (let i = 0; i < 50; i++) await new Promise((r) => setImmediate(r));
};
const indexCalls = (m: { execs: Call[] }) => m.execs.filter((c) => c.args[1] === INDEX_SH);
const rmCall = (user = FILES_USER): Call => ({ cmd: "rm", args: ["-f", `${DOWNLOAD}/${TEMP}`], user });
const passwdCall: Call = { cmd: "/system/bin/sh", args: ["-c", FILES_PASSWD_SH], user: 0 };
const indexCall = (name: string): Call => ({ cmd: "/system/bin/sh", args: ["-c", INDEX_SH, "sh", `${DOWNLOAD}/${name}`], user: 0 });

// ---- sendFile ----

test("sendFile: the in script as FILES_USER (never root) in SHARED_ROOT/Download, with the name, the size and the temp", async () => {
	const m = machine();
	const seen: number[] = [];
	const name = await send(m.vm, bytesFile(4096, "trip-notes.pdf"), { onBytes: (n) => seen.push(n) });
	assert.equal(name, "trip-notes.pdf");
	assert.notEqual(FILES_USER, 0);
	assert.equal(m.spawns.length, 1);
	const s = m.spawns[0]!;
	assert.equal(s.cmd, "/system/bin/sh");
	assert.deepEqual(s.args, ["-c", IN_SH, "sh", "trip-notes.pdf", "4096", `${SHARED_ROOT}/Download`, ".wasmdroid-in.t1"]);
	assert.equal(s.user, FILES_USER);
	assert.equal(seen.at(-1), 4096);
	assert.equal(Buffer.concat(s.got).length, 4096);
	assert.deepEqual(s.kills, []);
	assert.deepEqual(m.execs[0], passwdCall, "the passwd step first, as root");
});

test("sendFile: the name goes through downloadName; the guest's printed name is the answer", async () => {
	const m = machine({ inSh: { answer: (_got, args) => ({ out: args[3]!.replace(".pdf", " (1).pdf") }) } });
	assert.equal(await send(m.vm, bytesFile(10, "a:b?.pdf")), "a_b_ (1).pdf");
	assert.equal(m.spawns[0]!.args[3], "a_b_.pdf");
});

test("sendFile: INDEX starts as root on the landed path once the script ended, and is not awaited; indexed() and openDownloads wait for it", async () => {
	let release = () => {};
	const hold = new Promise<ExecResult>((r) => { release = () => r({ stdout: "Result: Bundle[{}]\n", stderr: "", exitCode: 0, signal: null }); });
	const m = machine({ exec: (c) => (c.args[1] === INDEX_SH ? hold : undefined) });
	const said: Array<string | null> = [];
	assert.equal(await send(m.vm, bytesFile(64, "song.mp3"), { onIndexed: (why) => said.push(why) }), "song.mp3");
	assert.deepEqual(m.execs.at(-1), indexCall("song.mp3"));
	assert.deepEqual(said, [], "the send did not wait for INDEX");
	let opened = false;
	const open = openDownloads(m.vm).then(() => { opened = true; });
	let waited = false;
	const idx = indexed(m.vm).then(() => { waited = true; });
	await new Promise((r) => setTimeout(r, 20));
	assert.equal(opened, false);
	assert.equal(waited, false);
	assert.ok(!m.execs.some((c) => c.cmd === "am"), "no am start before INDEX ended");
	release();
	await Promise.all([open, idx]);
	assert.deepEqual(said, [null]);
	assert.deepEqual(m.execs.at(-1), { cmd: "am", args: ["start", "-a", "android.intent.action.VIEW_DOWNLOADS"], user: 0 });
});

test("INDEX: a failed one runs once more a second later; told null when the second works, else why; never a third", async (t) => {
	t.mock.timers.enable({ apis: ["setTimeout"] });
	const ok = () => done("Result: Bundle[{}]\n");
	let answers: Array<() => Promise<ExecResult>> = [() => done("", 1, "no zygote64 under init\n"), ok];
	const m = machine({ exec: (c) => (c.args[1] === INDEX_SH ? (answers.shift() ?? ok)() : undefined) });
	const said: Array<[string | null, string]> = [];
	assert.equal(await send(m.vm, bytesFile(8, "a.txt"), { onIndexed: (why, path) => said.push([why, path]) }), "a.txt");
	await settle();
	assert.equal(indexCalls(m).length, 1);
	assert.equal(indexing(m.vm), true, "a retry waits: the queue is not empty");
	t.mock.timers.tick(999);
	await settle();
	assert.equal(indexCalls(m).length, 1);
	t.mock.timers.tick(1);
	await settle();
	await indexed(m.vm);
	assert.deepEqual(indexCalls(m), [indexCall("a.txt"), indexCall("a.txt")]);
	assert.deepEqual(said, [[null, `${DOWNLOAD}/a.txt`]]);
	assert.equal(indexing(m.vm), false);
	// Twice: an empty answer (content without Android's environment), then a rejected exec.
	answers = [() => done(""), () => Promise.reject(new Error("gone"))];
	await send(m.vm, bytesFile(8, "b.txt"), { onIndexed: (why, path) => said.push([why, path]) });
	await settle();
	t.mock.timers.tick(1000);
	await settle();
	await indexed(m.vm);
	assert.deepEqual(said[1], [`MediaStore did not index ${DOWNLOAD}/b.txt: gone`, `${DOWNLOAD}/b.txt`]);
	t.mock.timers.tick(5000);
	await settle();
	assert.equal(indexCalls(m).length, 4, "two tries each");
	assert.equal(indexing(m.vm), false);
});

test("INDEX: an answer with STREAM=null (MediaStore listed nothing) is not listed: tried once more, then told why", async (t) => {
	t.mock.timers.enable({ apis: ["setTimeout"] });
	const none = () => done("Result: Bundle[{android.intent.extra.STREAM=null}]\n");
	const ok = () => done("Result: Bundle[{android.intent.extra.STREAM=Supplier{VAL_PARCELABLE@64+128}}]\n");
	let answers = [none, ok];
	const m = machine({ exec: (c) => (c.args[1] === INDEX_SH ? (answers.shift() ?? ok)() : undefined) });
	const said: Array<[string | null, string]> = [];
	await send(m.vm, bytesFile(8, "a.txt"), { onIndexed: (why, path) => said.push([why, path]) });
	await settle();
	t.mock.timers.tick(1000);
	await settle();
	await indexed(m.vm);
	assert.deepEqual(indexCalls(m), [indexCall("a.txt"), indexCall("a.txt")], "STREAM=null runs once more");
	assert.deepEqual(said, [[null, `${DOWNLOAD}/a.txt`]], "the second answer listed it");
	answers = [none, none];
	await send(m.vm, bytesFile(8, "b.txt"), { onIndexed: (why, path) => said.push([why, path]) });
	await settle();
	t.mock.timers.tick(1000);
	await settle();
	await indexed(m.vm);
	assert.deepEqual(said[1], [`MediaStore did not index ${DOWNLOAD}/b.txt: Result: Bundle[{android.intent.extra.STREAM=null}]`, `${DOWNLOAD}/b.txt`]);
	assert.equal(indexCalls(m).length, 4);
});

test("INDEX: files that waited together are listed by one scan of Download; a file alone by its own path; indexing() is true until the queue is empty", async () => {
	const held: Array<() => void> = [];
	const m = machine({
		exec: (c) => (c.args[1] === INDEX_SH ? new Promise<ExecResult>((r) => held.push(() => r({ stdout: "Result: Bundle[{}]\n", stderr: "", exitCode: 0, signal: null }))) : undefined),
	});
	const said: Array<[string | null, string]> = [];
	const onIndexed = (why: string | null, path: string) => void said.push([why, path]);
	assert.equal(indexing(m.vm), false);
	await send(m.vm, bytesFile(8, "a.txt"), { onIndexed });
	assert.equal(indexing(m.vm), true);
	for (const n of ["b.txt", "c.txt", "d.txt"]) await send(m.vm, bytesFile(8, n), { onIndexed });
	held[0]!();
	await waitFor(() => held.length === 2, "the scan of Download");
	assert.deepEqual(indexCalls(m), [indexCall("a.txt"), { cmd: "/system/bin/sh", args: ["-c", INDEX_SH, "sh", DOWNLOAD], user: 0 }]);
	assert.deepEqual(said, [[null, `${DOWNLOAD}/a.txt`]]);
	held[1]!();
	await waitFor(() => said.length === 4, "b, c and d told");
	assert.deepEqual(said.slice(1), ["b.txt", "c.txt", "d.txt"].map((n) => [null, `${DOWNLOAD}/${n}`]));
	await indexed(m.vm);
	assert.equal(indexing(m.vm), false);
	await send(m.vm, bytesFile(8, "e.txt"), { onIndexed });
	assert.deepEqual(indexCalls(m).at(-1), indexCall("e.txt"));
	held[2]!();
	await indexed(m.vm);
	assert.equal(indexCalls(m).length, 3);
});

test("openDownloads waits at most OPEN_WAIT_MS (3 s) for the INDEX queue, then opens Download", async (t) => {
	assert.equal(OPEN_WAIT_MS, 3000);
	t.mock.timers.enable({ apis: ["setTimeout"] });
	const m = machine({ exec: (c) => (c.args[1] === INDEX_SH ? new Promise<ExecResult>(() => {}) : undefined) });
	await send(m.vm, bytesFile(8, "a.txt"));
	let opened = false;
	const open = openDownloads(m.vm).then(() => { opened = true; });
	await settle();
	t.mock.timers.tick(OPEN_WAIT_MS - 1);
	await settle();
	assert.equal(opened, false);
	assert.ok(!m.execs.some((c) => c.cmd === "am"));
	t.mock.timers.tick(1);
	await open;
	assert.deepEqual(m.execs.at(-1), { cmd: "am", args: ["start", "-a", "android.intent.action.VIEW_DOWNLOADS"], user: 0 });
	assert.equal(indexing(m.vm), true, "the INDEX still runs");
});

test("INDEX runs one at a time: two sends never run INDEX together; the second starts when the first ends; indexed() waits for the queue's end", async () => {
	const held: Array<() => void> = [];
	let running = 0, most = 0;
	const m = machine({
		exec: (c) => {
			if (c.args[1] !== INDEX_SH) return undefined;
			most = Math.max(most, ++running);
			return new Promise<ExecResult>((r) => held.push(() => {
				running--;
				r({ stdout: "Result: Bundle[{}]\n", stderr: "", exitCode: 0, signal: null });
			}));
		},
	});
	const said: Array<string | null> = [];
	await send(m.vm, bytesFile(8, "a.txt"), { onIndexed: (why) => said.push(why) });
	await send(m.vm, bytesFile(8, "b.txt"), { onIndexed: (why) => said.push(why) });
	await new Promise((r) => setTimeout(r, 20));
	assert.deepEqual(m.execs.filter((c) => c.args[1] === INDEX_SH), [indexCall("a.txt")], "b's INDEX waits for a's");
	let waited = false;
	const idx = indexed(m.vm).then(() => { waited = true; });
	held[0]!();
	await waitFor(() => held.length === 2, "b's INDEX");
	assert.deepEqual(m.execs.filter((c) => c.args[1] === INDEX_SH), [indexCall("a.txt"), indexCall("b.txt")]);
	await new Promise((r) => setTimeout(r, 20));
	assert.equal(waited, false, "indexed() waits for the queue's end, not only the INDEX that ran when it was called");
	// A third send while b's INDEX runs queues behind it, and indexed() waits for it too.
	await send(m.vm, bytesFile(8, "c.txt"), { onIndexed: (why) => said.push(why) });
	held[1]!();
	await waitFor(() => held.length === 3, "c's INDEX");
	assert.equal(waited, false);
	held[2]!();
	await idx;
	assert.equal(most, 1, "never two at once");
	assert.deepEqual(said, [null, null, null]);
});

test("sendFile: an abort ends the write, removes the temp as FILES_USER, rejects with Cancelled", async () => {
	const m = machine({ inSh: { hold: true } });
	const ac = new AbortController();
	const run = send(m.vm, bytesFile(4096, "big.bin"), { signal: ac.signal });
	await waitFor(() => m.spawns.length === 1, "the in script");
	ac.abort();
	await assert.rejects(run, (e: unknown) => e instanceof Cancelled);
	assert.deepEqual(m.spawns[0]!.kills, ["TERM"]);
	assert.equal(m.spawns[0]!.closed, true);
	assert.deepEqual(m.execs.at(-1), rmCall());
	assert.ok(!m.execs.some((c) => c.args[1] === INDEX_SH), "no INDEX");
});

test("sendFile: an abort before the start makes no guest call", async () => {
	const m = machine();
	const ac = new AbortController();
	ac.abort();
	await assert.rejects(send(m.vm, bytesFile(4, "a.txt"), { signal: ac.signal }), (e: unknown) => e instanceof Cancelled);
	assert.deepEqual(m.execs, []);
	assert.deepEqual(m.spawns, []);
});

test("sendFile: a cancel after the last byte, while the script ends, lands the file: the name, its INDEX, no kill and no clean-up", async () => {
	let tailEnds = () => {};
	const m = machine({ inSh: { tail: new Promise<void>((r) => { tailEnds = r; }) } });
	const ac = new AbortController();
	const run = send(m.vm, bytesFile(4096, "photo.jpg"), { signal: ac.signal });
	await waitFor(() => m.spawns[0]?.stdinDone === true, "the last byte");
	ac.abort();
	await new Promise((r) => setTimeout(r, 10));
	tailEnds();
	assert.equal(await run, "photo.jpg");
	assert.deepEqual(m.spawns[0]!.kills, []);
	assert.ok(!m.execs.some((c) => c.cmd === "rm"), "nothing removed");
	await indexed(m.vm);
	assert.deepEqual(m.execs.filter((c) => c.args[1] === INDEX_SH), [indexCall("photo.jpg")]);
	// The next send of the same cancelled transfer stops at its top.
	await assert.rejects(send(m.vm, bytesFile(8, "next.txt"), { signal: ac.signal }), (e: unknown) => e instanceof Cancelled);
});

test("sendFile: after the last byte only the idle limit guards the script's end: no answer for limitMs kills it", async () => {
	const m = machine({ inSh: { tail: new Promise<void>(() => {}) } });
	await assert.rejects(send(m.vm, bytesFile(64, "a.txt"), { limitMs: 30 }), { message: "no progress from the phone for 0.03 s" });
	assert.equal(m.spawns[0]!.stdinDone, true);
	assert.deepEqual(m.spawns[0]!.kills, ["KILL"]);
	assert.deepEqual(m.execs.at(-1), rmCall());
});

test("sendFile: no progress for limitMs kills the writer, removes the temp; the error says 'no progress from the phone for {limitMs / 1000} s'", async () => {
	const m = machine({ inSh: { hold: true } });
	await assert.rejects(send(m.vm, bytesFile(4096, "big.bin"), { limitMs: 30 }), { message: "no progress from the phone for 0.03 s" });
	assert.deepEqual(m.spawns[0]!.kills, ["KILL"]);
	assert.equal(m.spawns[0]!.closed, true);
	assert.deepEqual(m.execs.at(-1), rmCall());
});

test("sendFile: a cleanup that fails is named ('; also: could not remove …')", async () => {
	const ro = (c: Call) => (c.cmd === "rm" ? done("", 1, "rm: Read-only file system") : undefined);
	const m = machine({ inSh: { hold: true }, exec: ro });
	await assert.rejects(send(m.vm, bytesFile(4096, "big.bin"), { limitMs: 30 }),
		{ message: `no progress from the phone for 0.03 s; also: could not remove ${DOWNLOAD}/${TEMP}: rm: Read-only file system` });
	const c = machine({ inSh: { hold: true }, exec: ro });
	const ac = new AbortController();
	const run = send(c.vm, bytesFile(4096, "big.bin"), { signal: ac.signal });
	await waitFor(() => c.spawns.length === 1, "the in script");
	ac.abort();
	await assert.rejects(run, (e: unknown) => e instanceof Cancelled && e.message.endsWith(`; also: could not remove ${DOWNLOAD}/${TEMP}: rm: Read-only file system`));
});

test("sendFile: the script's codes are worded by the page: 'short N' and 'taken' (wasmdroid-text.ts), other lines are the guest's own", async () => {
	const short = machine({ inSh: { answer: () => ({ err: "short 3\n", code: 1 }) } });
	await assert.rejects(send(short.vm, bytesFile(10, "a.txt")), { message: filesShort(3, 10) });
	const taken = machine({ inSh: { answer: () => ({ err: "taken\n", code: 1 }) } });
	await assert.rejects(send(taken.vm, bytesFile(10, "song:1.mp3")), { message: filesTaken("song_1.mp3") });
	assert.equal(filesShort(3, 10), "the phone got 3 of 10 bytes");
	assert.equal(filesTaken("song_1.mp3"), "song_1.mp3 and song_1 (1).mp3 to song_1 (999).mp3 are taken in Download");
	assert.equal(filesTaken("README"), "README and README (1) to README (999) are taken in Download");
	assert.equal(filesTaken(".bashrc"), ".bashrc and .bashrc (1) to .bashrc (999) are taken in Download", "as the script splits a name: a leading dot is no extension");
	const mixed = machine({ inSh: { answer: () => ({ err: "mv: Operation not permitted\ntaken\n", code: 1 }) } });
	await assert.rejects(send(mixed.vm, bytesFile(10, "a.txt")), { message: `mv: Operation not permitted; ${filesTaken("a.txt")}` });
});

test("sendFile: the guest's own words are the error, 'No space left on device' kept", async () => {
	const m = machine({ inSh: { answer: () => ({ err: "cat: xwrite: No space left on device\n", code: 1 }) } });
	await assert.rejects(send(m.vm, bytesFile(4096, "big.bin")), { message: "cat: xwrite: No space left on device" });
	assert.ok(!m.execs.some((c) => c.cmd === "rm"), "the script removes its own temp");
	assert.ok(!m.execs.some((c) => c.args[1] === INDEX_SH), "no INDEX");
	const q = machine({ inSh: { answer: () => ({ code: 1 }) } });
	await assert.rejects(send(q.vm, bytesFile(8, "a.txt")), { message: "exit 1" });
});

test("sendFile: a file the browser cannot read stops the writer and says so; one that grew since it was chosen too", async () => {
	const broken = {
		name: "broken.bin",
		size: 10,
		stream: () => new ReadableStream<Uint8Array>({ start(c) { c.enqueue(new Uint8Array(3)); c.error(new DOMException("The file could not be read.", "NotReadableError")); } }),
	} as unknown as File;
	const m = machine();
	await assert.rejects(send(m.vm, broken), { message: "the browser could not read broken.bin after 0.0 MiB: The file could not be read." });
	assert.deepEqual(m.spawns[0]!.kills, ["TERM"]);
	assert.deepEqual(m.execs.at(-1), rmCall());
	const grew = { name: "grew.bin", size: 2, stream: () => new Blob([new Uint8Array(4)]).stream() } as unknown as File;
	const g = machine();
	await assert.rejects(send(g.vm, grew), { message: "the browser could not read grew.bin (it changed since it was chosen)" });
	assert.deepEqual(g.execs.at(-1), rmCall());
});

test("sendFile: a temp name that is not .wasmdroid-in.* is refused before any guest call", async () => {
	const m = machine();
	await assert.rejects(send(m.vm, bytesFile(4, "a.txt"), { temp: "../x" }), /temp/);
	assert.deepEqual(m.execs, []);
});

// ---- the passwd step ----

test("ensureFilesUser: the bind runs once per machine, as root; a failed one says why and runs again next time", async () => {
	const m = machine();
	await Promise.all([ensureFilesUser(m.vm), ensureFilesUser(m.vm)]);
	await send(m.vm, bytesFile(4, "a.txt"));
	await listShared(m.vm, "Download").catch(() => {});
	assert.deepEqual(m.execs.filter((c) => c.args[1] === FILES_PASSWD_SH), [passwdCall]);
	let fail = true;
	const f = machine({ exec: (c) => (c.args[1] === FILES_PASSWD_SH && fail ? done("", 1, "mount: Permission denied") : undefined) });
	await assert.rejects(send(f.vm, bytesFile(4, "a.txt")), { message: "the phone could not be set up for files: mount: Permission denied" });
	assert.deepEqual(f.spawns, [], "no write without the files user");
	fail = false;
	assert.equal(await send(f.vm, bytesFile(4, "a.txt")), "a.txt");
	assert.equal(f.execs.filter((c) => c.args[1] === FILES_PASSWD_SH).length, 2);
});

// ---- listShared ----

const record = (size: number, mtime: number, rel: string) => `${size} ${mtime}.340755000 ${rel}\0`;

test("listShared: as FILES_USER, find to 3 subfolders, dot names pruned; newest first, 500 kept, the rest counted", async () => {
	let out = "1796923100\n";
	for (let i = 0; i < 599; i++) out += record(i, 1796900000 + ((i * 7919) % 600), `f${i}.jpg`);
	out += record(42, 1796923000, "Screenshots/shot.png");
	out += record(1, 1796923050, "../escape.txt") + record(1, 1796923050, "/abs.txt") + record(1, 1796923050, "a/../b.txt") + "garbage\0";
	const m = machine({ exec: (c) => (c.args[1] === LIST_SH ? done(out) : undefined) });
	const list = await listShared(m.vm, "Pictures");
	assert.deepEqual(m.execs.at(-1), { cmd: "/system/bin/sh", args: ["-c", LIST_SH, "sh", `${SHARED_ROOT}/Pictures`], user: FILES_USER });
	assert.match(LIST_SH, /find "\$1" -mindepth 1 -maxdepth 4 -name '\.\*' -prune -o -type f -printf '%s %T@ %P\\0'/);
	assert.equal(list.guestNow, 1796923100);
	assert.equal(list.files.length, 500);
	assert.equal(list.more, 100);
	assert.ok(list.files.every((f, i) => i === 0 || list.files[i - 1]!.mtime >= f.mtime));
	assert.deepEqual(list.files.find((f) => f.rel === "Screenshots/shot.png"), { path: `${SHARED_ROOT}/Pictures/Screenshots/shot.png`, rel: "Screenshots/shot.png", size: 42, mtime: 1796923000.340755 });
	assert.ok(!list.files.some((f) => f.rel.includes("..") || f.rel.startsWith("/")));
	// A zip lists with its own limit (`max`): all 600 here, the newest first, none counted as more.
	const all = await listShared(m.vm, "Pictures", ZIP_MAX_ENTRIES);
	assert.deepEqual([all.files.length, all.more], [600, 0]);
	assert.ok(all.files.every((f, i) => i === 0 || all.files[i - 1]!.mtime >= f.mtime));
	const two = await listShared(m.vm, "Pictures", 2);
	assert.deepEqual([two.files.map((f) => f.rel), two.more], [list.files.slice(0, 2).map((f) => f.rel), 598]);
});

test("listShared: Camera is DCIM/Camera; a missing folder (No such file, or FUSE's Invalid argument) is an empty list, not an error", async () => {
	for (const why of ["No such file or directory", "Invalid argument"]) {
		const m = machine({ exec: (c) => (c.args[1] === LIST_SH ? done("1796923100\n", 1, `find: ${c.args[3]}: ${why}\n`) : undefined) });
		assert.deepEqual(await listShared(m.vm, "Camera"), { files: [], more: 0, guestNow: 1796923100 });
		assert.equal(m.execs.at(-1)!.args[3], `${SHARED_ROOT}/DCIM/Camera`);
	}
});

test("listShared: errors about subfolders keep the files find printed and are given as `skipped`; one about the folder itself, or none naming a path, is the guest's words; no clock line is an error", async () => {
	const M = `${SHARED_ROOT}/Music`;
	const sub = machine({ exec: (c) => (c.args[1] === LIST_SH ? done(`1796923100\n${record(1, 1796923000, "a.mp3")}`, 1, `find: ${M}/x: Permission denied\nfind: '${M}/y/z': No such file or directory\n`) : undefined) });
	const l = await listShared(sub.vm, "Music");
	assert.deepEqual(l.files.map((f) => f.rel), ["a.mp3"]);
	assert.equal(l.skipped, `find: ${M}/x: Permission denied; find: '${M}/y/z': No such file or directory`);
	const none = machine({ exec: (c) => (c.args[1] === LIST_SH ? done("1796923100\n", 1, `find: ${M}/x: Permission denied\n`) : undefined) });
	assert.deepEqual(await listShared(none.vm, "Music"), { files: [], more: 0, guestNow: 1796923100, skipped: `find: ${M}/x: Permission denied` });
	const ok = machine({ exec: (c) => (c.args[1] === LIST_SH ? done(`1796923100\n${record(1, 1796923000, "a.mp3")}`) : undefined) });
	assert.equal((await listShared(ok.vm, "Music")).skipped, undefined);
	for (const err of [`find: ${M}: Permission denied`, "find: unknown option -printf", `find: ${M}x/y: Permission denied`]) {
		const m = machine({ exec: (c) => (c.args[1] === LIST_SH ? done(`1796923100\n${record(1, 1796923000, "a.mp3")}`, 1, `${err}\n`) : undefined) });
		await assert.rejects(listShared(m.vm, "Music"), { message: err });
	}
	const n = machine({ exec: (c) => (c.args[1] === LIST_SH ? done("", 1, "sh: date: not found\n") : undefined) });
	await assert.rejects(listShared(n.vm, "Music"), { message: "sh: date: not found" });
});

// ---- listFolders ----

const GiB = 1024 ** 3;
/** The six folders' paths, in the tree's order. */
const DIRS = FILES_TABS.map((t) => `${SHARED_ROOT}/${TAB_DIR[t]}`);
const counts = (...c: Array<[number, number]>) => FILES_TABS.map((tab, i) => ({ tab, count: c[i]![0], bytes: c[i]![1] }));

/**
 * A machine whose FOLDERS_SH runs in this machine's /bin/sh over `root` in SHARED_ROOT's place, with toybox's find (as
 * FOLDERS_SH calls it) on PATH: this machine's find, which prints each file's size with stat.
 */
function foldersHere(root: string) {
	const bin = mkdtempSync(join(tmpdir(), "files-bin-"));
	const size = process.platform === "darwin" ? "-exec /usr/bin/stat -f %z {} +" : "-printf '%s\\n'";
	writeFileSync(join(bin, "find"), `#!/bin/sh
[ "$#" = 13 ] && [ "$2 $3 $4 $5 $6 $7 $8 $9 \${10} \${11} \${12}" = "-mindepth 1 -maxdepth 4 -name .* -prune -o -type f -printf" ] && [ "\${13}" = '%s\\n' ] || { echo "find: not FOLDERS_SH's call: $*" >&2; exit 2; }
command -p find "$1" -mindepth 1 -maxdepth 4 -name '.*' -prune -o -type f ${size}
`, { mode: 0o755 });
	const m = machine({
		exec: (c) => {
			if (c.args[1] !== FOLDERS_SH) return undefined;
			const r = spawnSync("/bin/sh", c.args.map((a) => a.replace(SHARED_ROOT, root)), { cwd: root, encoding: "utf8", env: { ...process.env, PATH: `${bin}:${process.env.PATH}` } });
			return done(r.stdout, r.status ?? 1, r.stderr.replaceAll(root, SHARED_ROOT));
		},
	});
	return { ...m, done: () => rmSync(bin, { recursive: true, force: true }) };
}

test("files: listFolders parses one command's output for the six folders, and a missing folder is empty", async () => {
	// One command as FILES_USER for the six folders, in the tree's order: each folder's line `/`, then one size per file.
	const out = "/\n12\n30\n/\n/\n5\n/\n/\n/\n7\n7\n7\n";
	const m = machine({ exec: (c) => (c.args[1] === FOLDERS_SH ? done(out) : undefined) });
	assert.deepEqual(await listFolders(m.vm), counts([2, 42], [0, 0], [1, 5], [0, 0], [0, 0], [3, 21]));
	assert.deepEqual(m.execs, [passwdCall, { cmd: "/system/bin/sh", args: ["-c", FOLDERS_SH, "sh", ...DIRS], user: FILES_USER }]);
	assert.ok(!/%[pPfhH]/.test(FOLDERS_SH), "the script prints no name: a file's name cannot change what the page reads");
	// Sizes past 4 GiB add up in the page, not in the guest's shell.
	const big = machine({ exec: (c) => (c.args[1] === FOLDERS_SH ? done(`/\n${3 * GiB}\n${3 * GiB}\n/\n/\n/\n/\n/\n`) : undefined) });
	assert.deepEqual((await listFolders(big.vm))[0], { tab: "Download", count: 2, bytes: 6 * GiB });
	// A folder that went between the test and find (FUSE says Invalid argument): empty; the others stand.
	for (const why of ["No such file or directory", "Invalid argument"]) {
		const gone = machine({ exec: (c) => (c.args[1] === FOLDERS_SH ? done("/\n4\n/\n/\n/\n/\n/\n", 1, `find: ${DIRS[1]}: ${why}\n`) : undefined) });
		assert.deepEqual(await listFolders(gone.vm), counts([1, 4], [0, 0], [0, 0], [0, 0], [0, 0], [0, 0]), why);
	}
	// A subfolder find could not read: what it printed counts.
	const sub = machine({ exec: (c) => (c.args[1] === FOLDERS_SH ? done("/\n/\n/\n9\n/\n/\n/\n", 1, `find: ${DIRS[2]}/Private: Permission denied\n`) : undefined) });
	assert.deepEqual(await listFolders(sub.vm), counts([0, 0], [0, 0], [1, 9], [0, 0], [0, 0], [0, 0]));
	// Other words, or not the six folders' lines: the guest's words.
	for (const [o, code, err] of [["/\n/\n/\n/\n/\n/\n", 1, `find: ${SHARED_ROOT}: Permission denied`], ["", 127, "sh: find: not found"], ["/\n/\n/\n", 0, ""]] as const) {
		const bad = machine({ exec: (c) => (c.args[1] === FOLDERS_SH ? done(o, code, err && `${err}\n`) : undefined) });
		await assert.rejects(listFolders(bad.vm), { message: err || "the phone listed 3 of 6 folders" });
	}
	// The script itself, in this machine's shell: names with spaces, newlines, quotes and $ are files like any other; dot
	// names and files past 3 subfolders are left out (as in a folder's list); a missing folder is empty.
	const root = mkdtempSync(join(tmpdir(), "files-folders-"));
	const put = (rel: string, n: number) => {
		mkdirSync(join(root, rel, ".."), { recursive: true });
		writeFileSync(join(root, rel), new Uint8Array(n));
	};
	try {
		put("Download/a b.txt", 3);
		put("Download/new\nline.txt", 4);
		put(`Download/it's "quoted".pdf`, 5);
		put("Download/$(touch pwned).sh", 6);
		put("Download/sub/deep.txt", 8);
		put("Download/1/2/3/l4.txt", 9);
		put("Download/1/2/3/4/l5.txt", 100);
		put("Download/.hidden", 100);
		put("Download/.dot/in.txt", 100);
		mkdirSync(join(root, "DCIM"));
		mkdirSync(join(root, "Pictures"));
		put("Documents/-rf", 2);
		put("Movies/empty.mp4", 0);
		const here = foldersHere(root);
		try {
			assert.deepEqual(await listFolders(here.vm), counts([6, 35], [0, 0], [0, 0], [1, 2], [0, 0], [1, 0]));
			assert.ok(!existsSync(join(root, "pwned")) && !existsSync("pwned"), "no name ran");
		} finally {
			here.done();
		}
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
	// The tree's line for a folder.
	assert.equal(folderLine({ count: 0, bytes: 0 }), "empty");
	assert.equal(folderLine({ count: 1, bytes: 2048 }), "1 file · 2 KB");
	assert.equal(folderLine({ count: 3, bytes: 12_400_000 }), "3 files · 12.4 MB");
	// A whole ".0" is left out of a folder's line (a file's size keeps it).
	assert.equal(folderLine({ count: 1, bytes: 48_000_000 }), "1 file · 48 MB");
	assert.equal(folderLine({ count: 12, bytes: 12_000_000 }), "12 files · 12 MB");
	assert.equal(folderLine({ count: 2, bytes: 2_000_000_000 }), "2 files · 2 GB");
	assert.equal(folderLine({ count: 2, bytes: 1_050_000 }), "2 files · 1.1 MB");
	assert.equal(folderLine({ count: 600, bytes: 600 }), "600 files · 600 B");
});

test("files: hostile file names show as plain text and are passed as one argument", async () => {
	const NAMES = ["a b.txt", "new\nline.txt", `it's "quoted".pdf`, "$(touch pwned).sh", "`id`.txt", "<img src=x onerror=alert(1)>.png", "-rf", "--help", "a;b|c&d.txt", "x\\y.txt"];
	let out = "1796923100\n";
	NAMES.forEach((n, i) => (out += record(i + 1, 1796923000 + i, n)));
	const m = machine({ exec: (c) => (c.args[1] === LIST_SH ? done(out) : undefined), cat: { bytes: enc("x") } });
	const list = await listShared(m.vm, "Download");
	assert.deepEqual(list.files.map((f) => f.rel).sort(), [...NAMES].sort(), "each name is one file, as it is");
	// Get: the path is one argument of test and of cat, never part of a script.
	for (const f of list.files) await readShared(m.vm, f);
	const paths = list.files.map((f) => `${DOWNLOAD}/${f.rel}`);
	assert.deepEqual(m.execs.filter((c) => c.cmd === "test").map((c) => c.args), paths.map((p) => ["-f", p]));
	assert.deepEqual(m.spawns.map((s) => [s.cmd, s.args]), paths.map((p) => ["cat", ["--", p]]));
	for (const c of m.execs.filter((c) => c.cmd === "/system/bin/sh")) assert.ok([LIST_SH, FILES_PASSWD_SH].includes(c.args[1]!), "every script is the page's own");
	// The tree: each name is its row's text, escaped; no element is made from a name.
	const { FilesTree } = await loadTsx(new URL("../src/components/android/FilesPanel.tsx", import.meta.url));
	const html = renderToStaticMarkup(createElement(FilesTree as (p: Record<string, unknown>) => null, {
		folders: { state: "ok", folders: counts([NAMES.length, 55], [0, 0], [0, 0], [0, 0], [0, 0], [0, 0]), room: null },
		open: "Download", list: { tab: "Download", state: "ok", files: list.files, more: 0, guestNow: list.guestNow, at: 0 }, saving: null, busy: false, off: false,
	}));
	const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#x27;");
	for (const n of NAMES) assert.ok(html.includes(`<span class="b-tree-name">${esc(n)}</span>`), n);
	assert.ok(!html.includes("<img"), "no element from a name");
	assert.ok(!readFileSync(new URL("../src/components/android/FilesPanel.tsx", import.meta.url), "utf8").includes("dangerouslySetInnerHTML"));
});

// ---- readShared ----

const shared = (rel: string, tab = "Download"): SharedFile => ({ path: `${SHARED_ROOT}/${tab}/${rel}`, rel, size: 16, mtime: 1796923000 });

test("readShared: readPaths of the one path as FILES_USER; never root", async () => {
	const m = machine({ cat: { bytes: enc("photo bytes") } });
	const blob = await readShared(m.vm, shared("Screenshots/shot.png", "Pictures"));
	assert.equal(await blob.text(), "photo bytes");
	const path = `${SHARED_ROOT}/Pictures/Screenshots/shot.png`;
	assert.deepEqual(m.execs.filter((c) => c.cmd === "test"), [{ cmd: "test", args: ["-f", path], user: FILES_USER }]);
	assert.deepEqual(m.spawns.map((s) => [s.cmd, s.args, s.user]), [["cat", ["--", path], FILES_USER]]);
	assert.deepEqual(m.execs.filter((c) => c.user !== FILES_USER), [passwdCall], "root only for the passwd step");
});

test("readShared: a path that is no plain file now (a folder, or gone) is refused before any read: no tar, the plain words", async () => {
	for (const rel of ["Album", "gone.jpg"]) {
		const m = machine({ exec: (c) => (c.cmd === "test" ? done("", 1) : undefined) });
		await assert.rejects(readShared(m.vm, shared(rel)), { message: FILE_GONE });
		assert.deepEqual(m.spawns, [], `${rel}: nothing read`);
		assert.deepEqual(m.execs.filter((c) => c.cmd === "test"), [{ cmd: "test", args: ["-f", `${DOWNLOAD}/${rel}`], user: FILES_USER }]);
	}
});

test("readShared: a read past `max` is killed at once and rejects with TooBigToRead (a file that grew since the list is not read whole)", async () => {
	const m = machine({ cat: { total: 48 * 1048576 } });
	const max = 1048576;
	await assert.rejects(readShared(m.vm, { ...shared("movie.mkv"), size: 16 }, { max }), (e: unknown) => e instanceof TooBigToRead && e.bytes > max);
	assert.deepEqual(m.spawns[0]!.kills, ["KILL"]);
	assert.equal(m.spawns[0]!.closed, true);
	assert.ok(m.spawns[0]!.made <= max + 4 * 65536, `read ${m.spawns[0]!.made} bytes`);
	const ok = machine({ cat: { total: max } });
	assert.equal((await readShared(ok.vm, shared("a.bin"), { max })).size, max, "exactly max is read");
});

test("readShared: no bytes for limitMs kills the read; the error says 'no progress from the phone'", async () => {
	const m = machine({ cat: { hold: true } });
	await assert.rejects(readShared(m.vm, shared("big.mp4"), { limitMs: 30 }), { message: "no progress from the phone for 0.03 s" });
	assert.deepEqual(m.spawns[0]!.kills, ["KILL"]);
	assert.equal(m.spawns[0]!.closed, true);
});

// ---- openDownloads ----

test("openDownloads: am start VIEW_DOWNLOADS, as root; a non-zero exit or an Error line rejects with Android's text", async () => {
	const m = machine();
	await openDownloads(m.vm);
	assert.deepEqual(m.execs, [{ cmd: "am", args: ["start", "-a", "android.intent.action.VIEW_DOWNLOADS"], user: 0 }]);
	const said = "Error: Activity not started, unable to resolve Intent { act=android.intent.action.VIEW_DOWNLOADS flg=0x10000000 }";
	const f = machine({ exec: (c) => (c.cmd === "am" ? done("Starting: Intent { act=android.intent.action.VIEW_DOWNLOADS }\n", 1, `${said}\n`) : undefined) });
	await assert.rejects(openDownloads(f.vm), { message: `Starting: Intent { act=android.intent.action.VIEW_DOWNLOADS }\n${said}` });
	const z = machine({ exec: (c) => (c.cmd === "am" ? done(`${said}\n`) : undefined) });
	await assert.rejects(openDownloads(z.vm), { message: said });
	const q = machine({ exec: (c) => (c.cmd === "am" ? done("", 255) : undefined) });
	await assert.rejects(openDownloads(q.vm), { message: "exit 255" });
});

test("root safety: across a send, a list and a read, root runs only the passwd step, INDEX and am; every file call is FILES_USER's", async () => {
	const m = machine({ exec: (c) => (c.args[1] === LIST_SH ? done("1796923100\n") : undefined) });
	await send(m.vm, bytesFile(16, "a.txt"));
	await listShared(m.vm, "Download");
	await readShared(m.vm, shared("a.txt"));
	await openDownloads(m.vm);
	const root = [...m.execs, ...m.spawns].filter((c) => c.user !== FILES_USER);
	assert.deepEqual(root.map((c) => (c.cmd === "am" ? "am" : c.args[1] === FILES_PASSWD_SH ? "passwd" : c.args[1] === INDEX_SH ? "index" : c.cmd)), ["passwd", "index", "am"]);
	assert.ok(root.every((c) => c.user === 0));
});
