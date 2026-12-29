// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The files portal's guest side: a file from the page into the phone's Download folder (sendFile), the six shared
// folders' counts (listFolders), the files of one of them (listShared), one of them read out (readShared), and
// Download opened on the phone (openDownloads), through the guest's tty server (vm.spawn, vm.exec). Every call that
// opens a shared file runs as FILES_USER (shell) through Android's FUSE view (SHARED_ROOT); root runs only the passwd
// step, INDEX and am, which open no path an app can change. What a running phone showed:
//   - A write as shell through /storage/emulated/0 lands as Android's own download does: owner 10082 (MediaProvider),
//     group 1023 (media_rw), the label media_rw_data_file with MediaProvider's categories; the mode is 0660 (FUSE
//     makes every create so). It is as fast as root's write to /data/media: about 61 MB/s, bound by the page's pipe.
//   - kwtty finds users in /etc/passwd, which is empty on this image: ensureFilesUser binds a root-owned copy with
//     the shell entry added over it, once per machine, before the first send, list or read. A save keeps the bind and a
//     reboot drops it; the default user stays root.
//   - A FUSE write gets a pending MediaStore row, which the Files app does not show until a scan: INDEX (content call
//     scan_file, as root with zygote64's environment; without it `content` prints nothing and exits 0) is queued after
//     each landed file and takes 1.6-1.7 s; one runs at a time, files that waited together get one scan of Download,
//     and a failed one runs once more. The send does not wait for it; a save of the phone does (indexing), and
//     openDownloads does for up to OPEN_WAIT_MS (indexed).
//   - mksh: `: > taken` under `set -C` ends the whole script, so IN_SH claims with `true` in a command substitution.
//     An EXIT trap's status replaces that of an `exit` from a TERM trap, so the page never reads the status after a
//     kill. FUSE refuses links and the characters : ? * " < > | \ in names (downloadName maps them to _), and says
//     "Invalid argument" for a missing folder.
//   - Out: shell's cat through FUSE, 244-518 MB/s. One read in 16 stalled, so a read runs under an idle limit.
//   - No Android notification: shell alone can post one, and no command gives it a tap that opens Download. The page's
//     own message opens it (am start VIEW_DOWNLOADS).
import type { KernelHandle } from "../../js/core/instance.ts";
import type { ExecResult, Subprocess } from "../../js/core/tty.ts";
import { cleanup, IDLE_MS, Idle, idleWatch, pipeCounted, readText, TooLong } from "./android-apk.ts";
import { guestName, NotAFile, readPaths } from "./upload.ts";
import { FILE_CHANGED, FILE_GONE, FILES_TABS, filesIdle, filesShort, filesTaken, filesUnread, filesUserFailed, foldersShort, type FilesTab } from "./wasmdroid-text.ts";

/** The user every shared-file call runs as: shell. Never root. */
export const FILES_USER = 2000;
/** Android's FUSE view of the shared storage, where a write lands as Android's own download does. */
export const SHARED_ROOT = "/storage/emulated/0";
/** Each tab's folder under SHARED_ROOT. */
export const TAB_DIR: Record<FilesTab, string> = { Download: "Download", Camera: "DCIM/Camera", Pictures: "Pictures", Documents: "Documents", Music: "Music", Movies: "Movies" };
/** The room the files leave free in the phone. */
export const FILES_MARGIN = 256 * 1048576;
/** The newest files a list holds. */
export const LIST_MAX = 500;
/** A read out may go this long with no bytes. */
export const READ_IDLE_MS = 60_000;
/** The HUD's tap waits this long at most for the INDEX queue, then opens Download. */
export const OPEN_WAIT_MS = 3000;

const SH = "/system/bin/sh";
const DOWNLOAD = `${SHARED_ROOT}/${TAB_DIR.Download}`;
const ROOT = 0;
/** The longest waits for the passwd step, INDEX and am (ms), and for a list. */
const EXEC_MS = 30_000;
const LIST_MS = 60_000;
/** A failed INDEX runs once more after this long. */
const INDEX_RETRY_MS = 1000;
const TEMP_NAME = /^\.wasmdroid-in\.[\w-]+$/;

/** A send ended by its signal. */
export class Cancelled extends Error {}
/** A read passed its `max`: `bytes` read when it was stopped. */
export class TooBigToRead extends Error {
	readonly bytes: number;
	constructor(bytes: number) {
		super(`read ${bytes} bytes, past the most a save takes`);
		this.bytes = bytes;
	}
}
/** The browser could not read the file being sent. */
class Unread extends Error {}

/**
 * The in script, as FILES_USER: `/system/bin/sh -c IN_SH sh NAME SIZE DIR TEMP`. In DIR it writes stdin to TEMP,
 * made with noclobber (a TEMP already there, a file or a link, stops it and is left as it is), and checks its size
 * is SIZE (else the line `short N`) by stat, not by reading it back, which delays a large file's COMPLETE. Then it
 * claims the first free name among NAME, `STEM (1).EXT` … `STEM (999).EXT` with noclobber (a name taken by a file, a
 * folder or a link is skipped; a claim that fails on a free name is an error; all taken: the line `taken`), moves TEMP
 * onto it and prints the name. Any exit before the end removes TEMP and the claimed name. sendFile words `short N` and
 * `taken` (filesShort, filesTaken).
 */
export const IN_SH = `set -C
cd "$3" || exit 1
T=$4 C=
case "$1" in
	?*.*) S=\${1%.*} E=.\${1##*.} ;;
	*) S=$1 E= ;;
esac
e=$(true 2>&1 > "$T") || { echo "$e" >&2; exit 1; }
trap 'rm -f "./$T"; [ -z "$C" ] || rm -f "./$C"' EXIT
trap 'exit 1' HUP INT TERM
cat >> "$T" || exit 1
n=$(stat -c %s "./$T") || exit 1
[ "$n" = "$2" ] || { echo "short $n" >&2; exit 1; }
N=$1 i=0
while :; do
	if [ ! -e "$N" ] && [ ! -L "$N" ]; then
		e=$(true 2>&1 > "$N") && break
		[ -e "$N" ] || [ -L "$N" ] || { echo "$e" >&2; exit 1; }
	fi
	i=$((i + 1))
	[ "$i" -le 999 ] || { echo taken >&2; exit 1; }
	N="$S ($i)$E"
done
C=$N
mv -f "./$T" "./$N" || exit 1
C=
printf '%s' "$N"`;

/** The list script, as FILES_USER: `sh -c LIST_SH sh DIR`. The guest's clock, then DIR's files to 3 subfolders deep, dot names left out, each `SIZE MTIME REL\0`. */
export const LIST_SH = `date +%s || exit
[ -d "$1" ] || exit 0
exec find "$1" -mindepth 1 -maxdepth 4 -name '.*' -prune -o -type f -printf '%s %T@ %P\\0'`;

/**
 * The folders script, as FILES_USER: `sh -c FOLDERS_SH sh DIR…`. For each DIR the line `/`, then one line per file of
 * LIST_SH's (to 3 subfolders deep, dot names left out) with its size only: no name is printed. A missing DIR has none.
 */
export const FOLDERS_SH = `s=0
for d; do
	echo /
	[ -d "$d" ] || continue
	find "$d" -mindepth 1 -maxdepth 4 -name '.*' -prune -o -type f -printf '%s\\n' || s=1
done
exit $s`;

/**
 * INDEX, as root: `sh -c INDEX_SH sh PATH`. MediaProvider scans PATH (a file, or a folder and all under it) as itself.
 * `content` needs Android's environment, read from the one zygote64 whose parent is init and whose owner is root: a
 * child zygote64 has just forked keeps its name for a moment, and an app may name itself so. `exec` lets a timeout's
 * kill reach `content`, not only the shell.
 */
export const INDEX_SH = `set -f
z=
for p in $(pidof zygote64); do
	case "$p" in *[!0-9]*) continue ;; esac
	[ "$(stat -c %u /proc/$p 2>/dev/null)" = 0 ] && grep -q '^PPid:[[:space:]]*1$' /proc/$p/status 2>/dev/null || continue
	[ -z "$z" ] || { echo "more than one zygote64 under init: $z $p" >&2; exit 1; }
	z=$p
done
[ -n "$z" ] || { echo "no zygote64 under init" >&2; exit 1; }
exec env $(tr '\\0' ' ' < /proc/$z/environ) content call --uri content://media --method scan_file --arg "$1"`;

/**
 * The passwd step, as root: unless /etc/passwd has the shell entry kwtty needs for FILES_USER, a copy of it with that
 * entry added is bound over it. The copy is staged in /data/local, root's own (shell owns /data/local/tmp, where it
 * could plant a link for root to follow).
 */
export const FILES_PASSWD_SH = "grep -q '^shell:x:2000:' /etc/passwd || { mkdir -p -m 700 /data/local/kw && { cat /etc/passwd; printf 'shell:x:2000:2000:shell:/data/local/tmp:/system/bin/sh\\n'; } > /data/local/kw/passwd && chmod 644 /data/local/kw/passwd && mount --bind /data/local/kw/passwd /etc/passwd; }";

/** A host file's name in Download: guestName's, with FAT's characters that FUSE refuses as _. */
export const downloadName = (name: string) => guestName(name).replace(/["*:<>?\\|]/g, "_");

/** A listed file's name and the sub-path above it ("" in the tab's own folder). */
export function relParts(rel: string): { name: string; sub: string } {
	const i = rel.lastIndexOf("/");
	return i < 0 ? { name: rel, sub: "" } : { name: rel.slice(i + 1), sub: rel.slice(0, i) };
}

export interface SharedFile {
	readonly path: string;
	/** The path under the tab's folder. */
	readonly rel: string;
	readonly size: number;
	/** Guest seconds. */
	readonly mtime: number;
}

export interface SharedList {
	/** The newest LIST_MAX (or the `max` asked for), newest first. */
	readonly files: readonly SharedFile[];
	/** The older files left out. */
	readonly more: number;
	/** The guest's clock when it listed (seconds). */
	readonly guestNow: number;
	/** find's words about subfolders it could not read (their files are left out), if any. */
	readonly skipped?: string;
}

const users = new WeakMap<KernelHandle, Promise<void>>();

/** The passwd step (FILES_PASSWD_SH), once per machine; a failed one runs again at the next call. */
export function ensureFilesUser(v: KernelHandle): Promise<void> {
	let run = users.get(v);
	if (run) return run;
	run = v.exec(SH, ["-c", FILES_PASSWD_SH], { user: ROOT, signal: AbortSignal.timeout(EXEC_MS) }).then((x) => {
		if (x.exitCode !== 0) throw new Error(filesUserFailed(`${x.stdout}${x.stderr}`.trim() || `exit ${x.exitCode}`));
	}, (e: unknown) => {
		throw new Error(filesUserFailed((e as Error)?.message ?? String(e)));
	});
	users.set(v, run);
	run.catch(() => {
		if (users.get(v) === run) users.delete(v);
	});
	return run;
}

/** A landed file's INDEX ended: null once MediaStore has the file at `path`, else why not. */
export type Told = (why: string | null, path: string) => void;
/** Each machine's INDEX queue: the files that wait, and the run that drains them (none: the queue is empty). */
const queues = new WeakMap<KernelHandle, { waiting: Array<{ path: string; told?: Told }>; run?: Promise<void> }>();

/**
 * One INDEX of `target` (a file, or a folder and all under it): null once MediaStore answered with what it listed, else
 * why not. An answer whose STREAM is null listed nothing (a path that is gone).
 */
async function indexOnce(v: KernelHandle, target: string): Promise<string | null> {
	try {
		const x = await v.exec(SH, ["-c", INDEX_SH, "sh", target], { user: ROOT, signal: AbortSignal.timeout(EXEC_MS) });
		if (x.exitCode === 0 && /^Result: /m.test(x.stdout) && !/\bSTREAM=null\b/.test(x.stdout)) return null;
		return `MediaStore did not index ${target}: ${`${x.stdout}${x.stderr}`.trim() || (x.exitCode === 0 ? "no answer" : `exit ${x.exitCode}`)}`;
	} catch (e) {
		return `MediaStore did not index ${target}: ${(e as Error)?.message ?? e}`;
	}
}

/**
 * Runs the queue's INDEX one at a time until no file waits: a file that waits alone is scanned by its path, files that
 * waited together by one scan of Download (each INDEX is a `content` app_process of about 1.7 s). A failed scan runs
 * once more after INDEX_RETRY_MS; each file's `told` gets the last answer.
 */
async function drain(v: KernelHandle, q: { waiting: Array<{ path: string; told?: Told }>; run?: Promise<void> }) {
	try {
		while (q.waiting.length) {
			const batch = q.waiting.splice(0);
			const target = batch.length === 1 ? batch[0]!.path : DOWNLOAD;
			let why = await indexOnce(v, target);
			if (why) {
				await new Promise((r) => setTimeout(r, INDEX_RETRY_MS));
				why = await indexOnce(v, target);
			}
			for (const w of batch) {
				try {
					w.told?.(why, w.path);
				} catch { /* a listener's error is not INDEX's */ }
			}
		}
	} finally {
		q.run = undefined;
	}
}

/** Queues INDEX on `path` (a landed file in Download) behind the machine's others. */
function startIndex(v: KernelHandle, path: string, told?: Told) {
	let q = queues.get(v);
	if (!q) queues.set(v, (q = { waiting: [] }));
	q.waiting.push({ path, told });
	q.run ??= drain(v, q);
}

/** True while the machine's INDEX queue is not empty: a landed file may still be hidden from Android's Files app. */
export const indexing = (v: KernelHandle): boolean => !!queues.get(v)?.run;

/** Resolves once the machine's INDEX queue is empty, those queued while it waits included; never rejects. */
export async function indexed(v: KernelHandle): Promise<void> {
	for (const q = queues.get(v); q?.run; ) await q.run;
}

export interface SendOptions {
	/** The temporary name in Download: `.wasmdroid-in.` then letters, digits, _ or -. */
	temp: string;
	/** The bytes sent so far. */
	onBytes: (sent: number) => void;
	/** Ends the send: it rejects with Cancelled. */
	signal: AbortSignal;
	/** No byte taken and no answer for this long ends the send (default IDLE_MS). */
	limitMs?: number;
	/** The landed file's INDEX ended: null once MediaStore has it, else why not (after a second try). */
	onIndexed?: Told;
}

/**
 * Sends `file` into Download (IN_SH as FILES_USER, the file's stream piped and counted); resolves with the name it
 * landed under, and queues its INDEX without waiting for it. An abort, the idle limit or a file the browser cannot read
 * kills the writer (TERM; KILL at the idle limit) and removes the temp as FILES_USER. An abort after the last byte
 * lets the file land (the script may have moved it already); the next send rejects at its top. When the script fails,
 * its lines are the error (its codes worded by the page, the tools' words as they are); it removes its temp itself.
 */
export async function sendFile(v: KernelHandle, file: File, o: SendOptions): Promise<string> {
	if (!TEMP_NAME.test(o.temp)) throw new Error(`not a temporary name: ${JSON.stringify(o.temp)}`);
	if (o.signal.aborted) throw new Cancelled("cancelled");
	const limitMs = o.limitMs ?? IDLE_MS, name = downloadName(file.name);
	let p: Subprocess | undefined;
	let stopWith: "TERM" | "KILL" | undefined;
	let stopped = false, spawned = false, over = false;
	// Kills the writer once it is there (a spawn that answers late is killed when it does) and hangs up, so cat ends too.
	const stop = (sig: "TERM" | "KILL") => {
		stopWith ??= sig;
		if (!p || stopped) return;
		stopped = true;
		p.kill(stopWith);
		p.close().catch(() => {});
	};
	const w = idleWatch(limitMs, () => stop("KILL"));
	let cancel = () => {};
	const cancelled = new Promise<never>((_, reject) => { cancel = () => reject(new Cancelled("cancelled")); });
	cancelled.catch(() => {});
	o.signal.addEventListener("abort", cancel, { once: true });
	const guard = <T>(x: Promise<T>) => Promise.race([w.guard(x), cancelled]);
	try {
		w.arm();
		await guard(ensureFilesUser(v));
		spawned = true;
		const spawning = v.spawn(SH, ["-c", IN_SH, "sh", name, String(file.size), DOWNLOAD, o.temp], { pty: false, user: FILES_USER });
		spawning.then((q) => {
			p = q;
			if (stopWith) stop(stopWith);
		}, () => {});
		const q = await guard(spawning);
		w.arm();
		const out = readText(q.stdout), err = readText(q.stderr);
		out.catch(() => {});
		err.catch(() => {});
		await guard(pipeCounted(file.stream(), q.stdin, file.size, (n) => {
			if (over) return;
			w.arm();
			o.onBytes(n);
		}).catch((e: unknown) => {
			throw new Unread(filesUnread(file.name, e instanceof TooLong ? FILE_CHANGED : (e as Error).message));
		}));
		// Past the last byte the script may have moved the file already: a cancel lets it land; only the idle limit ends it.
		const [stdout, stderr] = await w.guard(Promise.all([out, err]));
		const end = await w.guard(q.ended);
		over = true;
		w.stop();
		if (end.type === "exit" && end.code === 0 && stdout && !stdout.includes("/")) {
			startIndex(v, `${DOWNLOAD}/${stdout}`, o.onIndexed);
			return stdout;
		}
		const words = stderr.split("\n").map((l) => l.trim()).filter(Boolean).map((l) => {
			if (l === "taken") return filesTaken(name);
			const short = /^short (\d+)$/.exec(l);
			return short ? filesShort(Number(short[1]), file.size) : l;
		}).join("; ");
		const how = end.type === "exit" ? `exit ${end.code}` : end.type === "signal" ? `signal ${end.signal}` : `the session was ${end.type}`;
		// A script that did not exit (killed, or the session lost) may have left its temp.
		const also = end.type === "exit" ? "" : await cleanup(v, `remove ${DOWNLOAD}/${o.temp}`, "rm", ["-f", `${DOWNLOAD}/${o.temp}`], { user: FILES_USER });
		throw new Error((words || how) + also);
	} catch (e) {
		over = true;
		w.stop();
		if (!(e instanceof Idle || e instanceof Cancelled || e instanceof Unread)) throw e;
		stop("TERM");
		const also = spawned ? await cleanup(v, `remove ${DOWNLOAD}/${o.temp}`, "rm", ["-f", `${DOWNLOAD}/${o.temp}`], { user: FILES_USER }) : "";
		if (e instanceof Cancelled) throw new Cancelled(e.message + also);
		throw new Error((e instanceof Idle ? filesIdle(limitMs) : e.message) + also);
	} finally {
		w.stop();
		o.signal.removeEventListener("abort", cancel);
	}
}

/** A shared folder's files to 3 subfolders deep, as the tree shows them: how many, and their bytes. */
export interface FolderCount {
	readonly tab: FilesTab;
	readonly count: number;
	readonly bytes: number;
}

/** A list script (`sh -c script sh ARG…` as FILES_USER, under LIST_MS) and its stderr's lines. */
async function listRun(v: KernelHandle, script: string, args: readonly string[]): Promise<{ x: ExecResult; said: string[] }> {
	await ensureFilesUser(v);
	const signal = AbortSignal.timeout(LIST_MS);
	try {
		const x = await v.exec(SH, ["-c", script, "sh", ...args], { user: FILES_USER, signal });
		return { x, said: x.stderr.split("\n").map((l) => l.trim()).filter(Boolean) };
	} catch (e) {
		if (signal.aborted) throw new Error(filesIdle(LIST_MS));
		throw e;
	}
}
/** find's words that `dir` went between the test and find (through FUSE, "Invalid argument"). */
const goneLine = (dir: string, l: string) => [`find: ${dir}: `, `find: '${dir}': `].some((h) => l.startsWith(h)) && /(No such file or directory|Invalid argument)$/.test(l);
/** find's words about a subfolder of `dir` that went while it ran, or that it cannot read: the rest stands. */
const underLine = (dir: string, l: string) => [`find: ${dir}/`, `find: '${dir}/`].some((h) => l.startsWith(h));

/**
 * The six folders' counts (FOLDERS_SH as FILES_USER), in FILES_TABS' order: one guest command for all six. A missing
 * folder is empty; a subfolder find could not read leaves out its files, as listShared does.
 */
export async function listFolders(v: KernelHandle): Promise<readonly FolderCount[]> {
	const dirs = FILES_TABS.map((t) => `${SHARED_ROOT}/${TAB_DIR[t]}`);
	const { x, said } = await listRun(v, FOLDERS_SH, dirs);
	if (x.exitCode !== 0 && (!said.length || !said.every((l) => dirs.some((d) => goneLine(d, l) || underLine(d, l))))) throw new Error(said.join("; ") || `exit ${x.exitCode}`);
	const out: Array<{ count: number; bytes: number }> = [];
	for (const line of x.stdout.split("\n")) {
		if (line === "/") out.push({ count: 0, bytes: 0 });
		else if (/^\d+$/.test(line) && out.length) {
			out.at(-1)!.count++;
			out.at(-1)!.bytes += Number(line);
		}
	}
	if (out.length !== dirs.length) throw new Error(said.join("; ") || foldersShort(out.length, dirs.length));
	return FILES_TABS.map((tab, i) => ({ tab, ...out[i]! }));
}

/**
 * The files of `tab`'s folder (LIST_SH as FILES_USER), the newest `max` first (a zip lists with its own limit). A
 * missing folder is an empty list; subfolders find could not read are left out and named in `skipped`.
 */
export async function listShared(v: KernelHandle, tab: FilesTab, max = LIST_MAX): Promise<SharedList> {
	const dir = `${SHARED_ROOT}/${TAB_DIR[tab]}`;
	const { x, said } = await listRun(v, LIST_SH, [dir]);
	const failed = () => new Error(said.join("; ") || `exit ${x.exitCode}`);
	const nl = x.stdout.indexOf("\n");
	const guestNow = nl > 0 ? Number(x.stdout.slice(0, nl)) : NaN;
	if (!Number.isFinite(guestNow)) throw failed();
	let skipped: string | undefined;
	if (x.exitCode !== 0) {
		if (said.length && said.every((l) => goneLine(dir, l))) return { files: [], more: 0, guestNow };
		if (!said.length || !said.every((l) => underLine(dir, l))) throw failed();
		skipped = said.join("; ");
	}
	const all: SharedFile[] = [];
	for (const rec of x.stdout.slice(nl + 1).split("\0")) {
		const m = /^(\d+) (-?\d+(?:\.\d+)?) ([\s\S]+)$/.exec(rec);
		if (!m) continue;
		const rel = m[3]!;
		if (rel.startsWith("/") || rel.split("/").some((s) => s === "" || s === "." || s === "..")) continue;
		all.push({ path: `${dir}/${rel}`, rel, size: Number(m[1]), mtime: Number(m[2]) });
	}
	all.sort((a, b) => b.mtime - a.mtime);
	return { files: all.slice(0, max), more: Math.max(0, all.length - max), guestNow, ...(skipped ? { skipped } : {}) };
}

/**
 * One listed file's bytes (readPaths as FILES_USER), under an idle limit (default READ_IDLE_MS). A path that is no
 * plain file now (gone, or a folder) is refused before any read (FILE_GONE); a read past `max` bytes is stopped at
 * once and rejects with TooBigToRead, so a file that grew since the list never fills the page's memory. `onBytes`
 * gets the bytes read so far.
 */
export async function readShared(v: KernelHandle, f: SharedFile, o: { limitMs?: number; max?: number; onBytes?: (got: number) => void } = {}): Promise<Blob> {
	const limitMs = o.limitMs ?? READ_IDLE_MS, max = o.max ?? Infinity;
	// The read ends at the idle limit or past `max`, whichever comes first.
	const stop = new AbortController();
	const w = idleWatch(limitMs, () => stop.abort(new Idle()));
	try {
		w.arm();
		await w.guard(ensureFilesUser(v));
		const r = await w.guard(readPaths(v, [f.path], {
			user: FILES_USER,
			signal: stop.signal,
			fileOnly: true,
			onBytes: (got) => {
				w.arm();
				if (got > max && !stop.signal.aborted) stop.abort(new TooBigToRead(got));
				o.onBytes?.(got);
			},
		}));
		return r.blob;
	} catch (e) {
		if (e instanceof Idle) throw new Error(filesIdle(limitMs));
		if (e instanceof NotAFile) throw new Error(FILE_GONE);
		throw e;
	} finally {
		w.stop();
	}
}

/**
 * Opens Download on the phone (am start VIEW_DOWNLOADS, as root) once every pending INDEX has ended, so a new file is
 * listed, or after OPEN_WAIT_MS of waiting for them, so a long queue does not open it over what the visitor does later.
 */
export async function openDownloads(v: KernelHandle): Promise<void> {
	let t: ReturnType<typeof setTimeout> | undefined;
	await Promise.race([indexed(v), new Promise<void>((r) => { t = setTimeout(r, OPEN_WAIT_MS); })]);
	clearTimeout(t);
	const x = await v.exec("am", ["start", "-a", "android.intent.action.VIEW_DOWNLOADS"], { user: ROOT, signal: AbortSignal.timeout(EXEC_MS) });
	const said = `${x.stdout}${x.stderr}`.trim();
	if (x.exitCode !== 0 || /^Error/m.test(said)) throw new Error(said || `exit ${x.exitCode}`);
}
