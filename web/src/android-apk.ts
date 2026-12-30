// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The android page's APK install: a file dropped on the phone (the screen and its buttons) or picked
// with "Install APK" is installed into the running Android and opened, through the guest's tty server
// (kwbox tty: vm.spawn and vm.exec, as root). What the file is comes from its content (a zip's directory,
// zip-read.ts, android-bundle.ts): an .apk goes in as one file (step 2), a bundle (.apks, .xapk, .apkm) goes in
// as one install session (installSession) with the parts for 64-bit ARM; a file the page cannot use is refused
// before anything is sent. A .apk the zip reader cannot read installs as it always did (Android answers):
//   1. the code path of every package (cmd package list packages -f), to tell afterwards which
//      package the install made or replaced: every install gets a new code path, an update too;
//   2. cmd package install -g -S <size>, the file on its stdin as a stream: File.stream() piped
//      into the program's stdin, paced by the guest's vsock credit, so the page holds a chunk or
//      two of the file, never all of it;
//      A bundle: cmd package install-create, one install-write per part (the part's bytes, read from the
//      zip and inflated, on stdin) and install-commit; the page counts the bytes it sends for each part,
//      because Android answers Success with the declared size even when fewer came, and any failure before
//      the commit ends the session with install-abandon. One idle limit (IDLE_MS) covers the session: it
//      is re-armed by every chunk sent and every answer, and its end kills the running write.
//      An .xapk's game data (OBB files) is copied after the commit, as root, through a root-only staging folder
//      (writeGameData): one dd per file into the stage, held to the entry's size, then each file is renamed into the
//      app's OBB folder, so no root call touches a path the app can change. A failure removes the stage and the files
//      moved, and leaves the app installed.
//   3. the package whose code path changed, and its launcher activity (cmd package
//      resolve-activity --brief, MAIN and LAUNCHER): none means "installed, it has no app icon";
//   4. cmd activity start-activity -W on it, as the launcher would start it.
// Once Android installed a package, the page is told which (`installed`: the Debug panel's app under test).
// The status line `apk` shows each stage, and Android's own text when the install fails (the
// Failure [...] of cmd package install). One install at a time: a file that comes while one runs
// is refused, with a message (`apk refused`), and so is one that comes while the page says it may not
// start one (`busy`: a Save runs). A drop anywhere else on the page is swallowed, so the browser
// never navigates away from the running Android to show the file. With `files` set the whole page takes a drop: a file
// drag tells the page the stage's targets for it and the one under the pointer (`drag`, android-drop.ts dragTargets),
// and a drop goes where its target says (routeDrop): Install the app to the install path, Add to Download or the Files
// panel's drop area into the phone; outside a target, today's default (below). The page is told when an install
// starts and ends, and the share of its bytes sent (`setBusy`, for its Install APK button); each
// install is a Transfers row of its bytes sent and its end (`transfer`). It wires that button's
// click to the file input. installing() names the file of the install that runs, which the page's
// change of CPUs waits for. One saved phone's file (.wasmdroid, wasmdroid-file.ts) dropped
// or picked alone is no APK: it goes to the page's load (`saveFile`). A drop's other files go into the phone (`files`).
// An install that would leave the data disk's changed blocks over what a save holds (`dataBlocks`, DATA_RAW_MAX) goes
// ahead; the status line `apk room` says so before the install starts (after the free-space check), with both sizes
// (`ApkRun.saveRoom`), and is removed when the file is refused or the install fails before it ended.
// Every attempt is recorded in `runs` (times in ms on the page clock, performance.now()).
import type { KernelHandle } from "../../js/core/instance.ts";
import type { ExecResult, Subprocess } from "../../js/core/tty.ts";
import { bundlePlan, damaged, gameNoRoom, kindOf, Refusal, REFUSE_UNKNOWN, type BundlePlan, type FileKind, type GameFile } from "./android-bundle.ts";
import { DATA_RAW_MAX, dataRawBytes } from "./android-manifest.ts";
import type { TransferHandle, TransferStart, TransferState } from "./android-transfers.ts";
import { dragTargets, dragWatch, dropItems, routeDrop, splitDrop, type DropAt, type DropTarget, type DropUi } from "./android-drop.ts";
import { saveRoomLost } from "./wasmdroid-text.ts";
import { isSaveFile } from "./wasmdroid-file.ts";
import { NOT_ZIP, ZipDamaged, zipDirectory, zipEntryStream, type ZipEntry } from "./zip-read.ts";

export interface ApkRun {
	file: string;
	size: number;
	via: "drop" | "button" | "agent";
	/** running, then opened, no-icon (installed, no launcher activity), installed (not opened: the agent's call ended), failed, or refused (another install ran, or busy). */
	result: "running" | "opened" | "no-icon" | "installed" | "failed" | "refused";
	/** When the file came (the drop or the pick), when the send started, and when each stage ended. */
	at: number;
	sending?: number;
	sent?: number;
	installed?: number;
	opened?: number;
	/** The package the install made or replaced, and its launcher activity. */
	pkg?: string;
	activity?: string;
	/** What the file is, by its content; for a bundle: the parts sent and the other-CPU parts left out (file names), and the game data bytes. */
	format?: FileKind;
	parts?: string[];
	left?: string[];
	gameBytes?: number;
	/** The save image's size after the install (bytes), when it passes what a save holds. */
	saveRoom?: number;
	/** What Android printed: install, then start-activity. */
	android?: string;
	launch?: string;
	/** The message the status line shows at the end. */
	message?: string;
	/** A refusal because an install runs or a Save does (try again later), not because of the file. */
	busy?: boolean;
}
/** An install's Transfers row at its end: installed (opened or not) is done; a refusal, a failure, or an end that said none, failed. */
export const APK_ROW_END: Readonly<Record<ApkRun["result"], Exclude<TransferState, "running">>> = {
	opened: "done", "no-icon": "done", installed: "done", failed: "failed", refused: "failed", running: "failed",
};

interface Options {
	/** Where a drop installs (the phone column). */
	zone: HTMLElement;
	/** An install runs (busy, "Installing…", the share of its bytes sent, null while none are) or ended (not busy, "Install APK"). */
	setBusy: (busy: boolean, label: string, progress?: number | null) => void;
	/** A row for an install that starts (the Transfers tab's), told its bytes sent and its end. */
	transfer?: (o: TransferStart) => TransferHandle;
	/** The file input a pick comes from (its change event). */
	input: HTMLInputElement;
	/** A status line set (null: removed). */
	status: (key: string, value: string | null) => void;
	log: (m: string) => void;
	/** Why no install may start now (a Save runs), with what to do instead; undefined when one may. */
	busy?: () => string | undefined;
	/** Opens the "Will my app work?" panel (#apk-panel), for a refused bundle or a failed install. */
	explain?: () => void;
	/** Where one saved phone's file (a .wasmdroid, dropped or picked alone) goes instead of an install: the page's load. */
	saveFile?: (f: File) => void;
	/** The data disk's changed blocks now, or undefined when not known: an install that would pass the save limit says so. */
	dataBlocks?: (vm: KernelHandle) => number | undefined;
	/** Android installed `pkg` (it made or replaced it): the Debug panel's app under test. */
	installed?: (pkg: string) => void;
	/** A file drag over the page: the stage's targets for it and the one under the pointer (null: it left or ended). */
	drag?: (over: DropUi | null) => void;
	/** What a drag or a drop is over: a stage target, the Files panel's drop area ("files"), or neither. */
	targetAt?: (target: EventTarget | null) => DropAt;
	/**
	 * The files a drop sends into the phone instead of an install (the folders counted, and refused); `onTarget`: dropped
	 * on a target or the Files panel's drop area. Set: drops anywhere on the page route.
	 */
	files?: (files: File[], folders: number, onTarget: boolean) => void;
	/** The person's APK, dropped or picked, goes to an install now: an AI that drives pauses first. */
	onTake?: () => void;
}

/** The save image's bytes (android-manifest.ts dataRawBytes) after `bytes` more are written onto `blocks` changed blocks. */
export const saveRoomAfter = (blocks: number, bytes: number) => dataRawBytes(blocks + Math.ceil(bytes / 4096));

const INSTALL_TIMEOUT_MS = 600_000;
const EXEC_TIMEOUT_MS = 120_000;
/** A bundle's install session may go this long with no chunk sent and no answer from Android. */
export const IDLE_MS = 600_000;
const MiB = (n: number) => (n / 1048576).toFixed(1);
const size = (n: number) => (n < 1048576 ? `${Math.ceil(n / 1024)} KiB` : `${MiB(n)} MiB`);
const s = (ms: number) => (Math.max(0, ms) / 1000).toFixed(1);

/** Every package's code path: `package:/data/app/~~X==/pkg-Y==/base.apk=pkg` (the path may hold "="). */
export async function codePaths(vm: KernelHandle): Promise<Map<string, string>> {
	const r = await vm.exec("cmd", ["package", "list", "packages", "-f"], { signal: AbortSignal.timeout(EXEC_TIMEOUT_MS) });
	if (r.exitCode !== 0) throw new Error(`cmd package list packages -f: ${(r.stderr || r.stdout).trim() || `exit ${r.exitCode}`}`);
	const m = new Map<string, string>();
	for (const l of r.stdout.split("\n")) {
		const line = l.trim();
		const eq = line.lastIndexOf("=");
		if (line.startsWith("package:") && eq > 8) m.set(line.slice(eq + 1), line.slice(8, eq));
	}
	return m;
}

/** A package with no launcher activity (installed, but nothing to open). */
export class NoLauncher extends Error {}

/** Starts `pkg`'s launcher activity as the launcher would; `found` gets the component before the start. */
export async function launchActivity(v: KernelHandle, pkg: string, o: { signal?: AbortSignal; found?: (comp: string) => void; started?: (out: string) => void } = {}): Promise<{ activity: string; ms: number; state?: string }> {
	const limit = () => AbortSignal.any([o.signal ?? new AbortController().signal, AbortSignal.timeout(EXEC_TIMEOUT_MS)]);
	const ra = await v.exec("cmd", ["package", "resolve-activity", "--brief", "-a", "android.intent.action.MAIN",
		"-c", "android.intent.category.LAUNCHER", pkg], { signal: limit() });
	const comp = ra.stdout.trim().split("\n").at(-1)?.trim() ?? "";
	if (!/^[\w.]+\/[\w.$]+$/.test(comp) && !/No activity found/.test(ra.stdout))
		throw new Error(`installed ${pkg}, but resolve-activity said: ${`${ra.stdout}${ra.stderr}`.trim() || `exit ${ra.exitCode}`}`);
	if (!/^[\w.]+\/[\w.$]+$/.test(comp)) throw new NoLauncher(`${pkg} has no launcher activity`);
	o.signal?.throwIfAborted();
	o.found?.(comp);
	const t0 = performance.now();
	const st = await v.exec("cmd", ["activity", "start-activity", "-W", "-a", "android.intent.action.MAIN",
		"-c", "android.intent.category.LAUNCHER", "-n", comp], { signal: limit() });
	const out = `${st.stdout}${st.stderr}`.trim();
	o.started?.(out);
	if (!/^Status: ok$/m.test(st.stdout)) throw new Error(`installed ${pkg}, but it did not open: ${out || `exit ${st.exitCode}`}`);
	const total = /^TotalTime: (\d+)/m.exec(st.stdout)?.[1];
	return { activity: comp, ms: total ? Number(total) : Math.round(performance.now() - t0), state: /^LaunchState: (\w+)/m.exec(st.stdout)?.[1] };
}

export async function readText(stream: ReadableStream<Uint8Array>): Promise<string> {
	const reader = stream.getReader();
	const dec = new TextDecoder();
	let t = "";
	for (;;) {
		const { done, value } = await reader.read();
		if (done) return t + dec.decode();
		t += dec.decode(value, { stream: true });
	}
}

/** Android's reason from cmd package install's output: the text in Failure [...], else the output. */
export function androidReason(out: string): string {
	const f = /Failure \[([\s\S]*?)\]\s*$/m.exec(out);
	return (f ? f[1]! : out).trim();
}

const BUNDLE = "This file is not a complete, signed APK. If it came out of a bundle, install the whole bundle file (.apks, .xapk or .apkm).";

/** One plain sentence for Android's reason (androidReason's text). */
export function plainReason(reason: string): string {
	const code = /^(INSTALL_[A-Z_]+)/.exec(reason.trim())?.[1] ?? "";
	if (code.startsWith("INSTALL_PARSE_FAILED_")) return BUNDLE;
	switch (code) {
		case "INSTALL_FAILED_NO_MATCHING_ABIS": return "This app has no version for 64-bit ARM phones.";
		case "INSTALL_FAILED_MISSING_SHARED_LIBRARY": return "This app needs a system library this phone does not have.";
		case "INSTALL_FAILED_OLDER_SDK": return "This app needs a newer Android version.";
		case "INSTALL_FAILED_INSUFFICIENT_STORAGE": return "The phone has no room for this app.";
		case "INSTALL_FAILED_UPDATE_INCOMPATIBLE": return "A different version of this app with another signature is installed.";
		case "INSTALL_FAILED_VERSION_DOWNGRADE": return "A newer version of this app is already installed.";
		default: return `Android refused this app: ${reason.trim()}.`;
	}
}

export class Idle extends Error {}

/** The free bytes of the data disk: `df -k /data`'s data line, its Available field (4th) times 1024. */
export async function freeBytes(v: KernelHandle): Promise<number> {
	const x = await v.exec("df", ["-k", "/data"], { signal: AbortSignal.timeout(EXEC_TIMEOUT_MS) });
	// The mount point column is not /data on this Android, so only the number fields are read.
	const f = x.stdout.trim().split("\n").at(-1)?.trim().split(/\s+/) ?? [];
	const n = f.length >= 4 && /^\d+$/.test(f[3]!) && /^\d+$/.test(f[1]!) ? Number(f[3]) : NaN;
	if (x.exitCode !== 0 || !Number.isFinite(n)) throw new Error(`df -k /data: ${`${x.stdout}${x.stderr}`.trim() || `exit ${x.exitCode}`}`);
	return n * 1024;
}

/** Where an app's game data goes: the data disk's own path (the guest's /storage bind mounts are not used), written as root. */
export const OBB_ROOT = "/data/media/0/Android/obb";
export const OBB_USER = 0;
/** The root-only folder a copy is staged in (/data/local/tmp is not writable by apps). */
export const OBB_STAGE = "/data/local/tmp/wasmdroid-obb";
/** The group Android gives an app's OBB folder (ext_obb_rw). */
const OBB_GROUP = 1079;

/** A streamed entry held more bytes than its directory says. */
export class TooLong extends Error {}

/** The idle limit of a copy or a session: `arm()` after every chunk and answer; at `limitMs` of none, `signal` aborts, `guard` rejects with Idle and `onIdle` runs. */
export function idleWatch(limitMs: number, onIdle: () => void) {
	const ctl = new AbortController();
	const aborted = new Promise<never>((_, reject) => ctl.signal.addEventListener("abort", () => reject(new Idle())));
	aborted.catch(() => {});
	let timer: ReturnType<typeof setTimeout> | undefined;
	return {
		signal: ctl.signal,
		guard: <T>(p: Promise<T>) => Promise.race([p, aborted]),
		arm() {
			clearTimeout(timer);
			timer = setTimeout(() => {
				ctl.abort();
				onIdle();
			}, limitMs);
		},
		stop() {
			clearTimeout(timer);
		},
	};
}

/**
 * Pipes `src` into `dst`, counting the bytes (`tick` gets the count so far). Resolves with the bytes sent; EPIPE (the
 * reader stopped, its own answer says why) resolves too. More than `size` bytes rejects with TooLong and ends the pipe;
 * any other error rejects with the bytes sent so far in its message.
 */
export async function pipeCounted(src: ReadableStream<Uint8Array>, dst: WritableStream<Uint8Array>, size: number, tick: (sent: number) => void): Promise<number> {
	let sent = 0;
	const counted = src.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
		transform(c, ctl) {
			sent += c.length;
			if (sent > size) return ctl.error(new TooLong());
			tick(sent);
			ctl.enqueue(c);
		},
	}));
	try {
		await counted.pipeTo(dst);
	} catch (e) {
		if (e instanceof TooLong) throw e;
		if ((e as { code?: unknown }).code !== "EPIPE") throw new Error(`after ${MiB(sent)} MiB: ${(e as Error).message}`);
	}
	return sent;
}

/** An entry's stream; a damaged zip says which file. */
async function openEntry(file: Blob, entry: ZipEntry, name: string): Promise<ReadableStream<Uint8Array>> {
	try {
		return await zipEntryStream(file, entry);
	} catch (e) {
		if (e instanceof ZipDamaged) throw new Error(`the file is damaged: ${name}: ${e.message}`);
		throw e;
	}
}

const tooLong = (name: string, size: number) => new Error(`the file is damaged: ${name} holds more than the ${size} bytes its directory says`);

/** Runs a cleanup call; what failed (it rejected or answered a nonzero exit code) is returned as `; also: could not ...`, else "". */
export async function cleanup(v: KernelHandle, what: string, cmd: string, args: string[], opt: { user?: number } = {}): Promise<string> {
	try {
		const x = await v.exec(cmd, args, { ...opt, signal: AbortSignal.timeout(EXEC_TIMEOUT_MS) });
		return x.exitCode === 0 ? "" : `; also: could not ${what}: ${`${x.stdout}${x.stderr}`.trim() || `exit ${x.exitCode}`}`;
	} catch (a) {
		return `; also: could not ${what}: ${(a as Error).message}`;
	}
}

/**
 * Copies an .xapk's game data, as root, through a root-only staging folder (OBB_STAGE): each file is written there (dd,
 * counted against the entry's size), given to the app's uid, then renamed into OBB_ROOT/<pkg> with `mv -T`, which never
 * follows a link at the target. No root call opens or changes a path the app can change. Any failure removes the stage,
 * the files moved and the folder this call made, and throws the reason. `say` gets the progress line without the file's
 * head, and while bytes go the game data's bytes sent so far.
 */
export async function writeGameData(v: KernelHandle, file: Blob, game: readonly GameFile[], pkg: string, r: ApkRun, say: (m: string, sent?: number) => void, limitMs = IDLE_MS): Promise<void> {
	const dir = `${OBB_ROOT}/${pkg}`;
	let running: Subprocess | undefined;
	const w = idleWatch(limitMs, () => running?.kill("KILL"));
	const as = { user: OBB_USER, signal: w.signal };
	const sh = async (cmd: string, args: string[]) => {
		const x = await w.guard(v.exec(cmd, args, as));
		w.arm();
		if (x.exitCode !== 0) throw new Error(`${cmd} ${args.join(" ")}: ${`${x.stdout}${x.stderr}`.trim() || `exit ${x.exitCode}`}`);
		return x;
	};
	const moved: string[] = [];
	let made = false, before = 0;
	try {
		w.arm();
		const listed = await sh("cmd", ["package", "list", "packages", "-U", pkg]);
		const uid = new RegExp(`^package:${pkg.replace(/\./g, "\\.")} uid:(\\d+)\\s*$`, "m").exec(listed.stdout)?.[1];
		if (!uid) throw new Error(`Android gave no user id for ${pkg}: ${listed.stdout.trim()}`);
		await sh("rm", ["-rf", OBB_STAGE]);
		await sh("mkdir", ["-m", "700", OBB_STAGE]);
		for (const [i, g] of game.entries()) {
			const path = `${OBB_STAGE}/${g.name}`;
			r.sending ??= Math.round(performance.now());
			const stream = await w.guard(openEntry(file, g.entry, g.name));
			const p = running = await w.guard(v.spawn("dd", [`of=${path}`, "bs=1048576"], { pty: false, user: OBB_USER }));
			w.arm();
			const out = readText(p.stdout), err = readText(p.stderr);
			out.catch(() => {});
			err.catch(() => {});
			let sent = 0;
			let shown = -Infinity;
			const line = () => say(`game data ${i + 1} of ${game.length}: ${MiB(sent)} of ${MiB(g.entry.size)} MiB (${s(performance.now() - r.at)} s)`, before + sent);
			line();
			try {
				sent = await w.guard(pipeCounted(stream, p.stdin, g.entry.size, (n) => {
					sent = n;
					w.arm();
					const now = performance.now();
					if (now - shown > 250) {
						shown = now;
						line();
					}
				}));
			} catch (e) {
				throw e instanceof TooLong ? tooLong(g.name, g.entry.size) : e instanceof Idle ? e : new Error(`${g.name}: the browser could not read it ${(e as Error).message}`);
			}
			const [, stderr] = await w.guard(Promise.all([out, err]));
			const end = await w.guard(p.ended);
			w.arm();
			running = undefined;
			if (end.type !== "exit" || end.code !== 0) {
				const lines = stderr.trim().split("\n").map((l) => l.trim());
				const why = lines.filter((l) => l.startsWith("dd:")).join("; ") || lines.join(" ").trim();
				throw new Error(`${g.name}: ${why || (end.type === "exit" ? `exit ${end.code}` : JSON.stringify(end))}`);
			}
			if (sent !== g.entry.size) throw new Error(`${g.name}: ${sent} of ${g.entry.size} bytes written`);
			line();
			before += sent;
		}
		const staged = game.map((g) => `${OBB_STAGE}/${g.name}`);
		await sh("chmod", ["660", ...staged]);
		await sh("chown", [`${uid}:${OBB_GROUP}`, ...staged]);
		made = (await w.guard(v.exec("test", ["-d", dir], as))).exitCode !== 0;
		if (made) {
			// The folder may have appeared since the test: then it is the app's, as an existing one.
			made = (await w.guard(v.exec("mkdir", ["-m", "2770", dir], as))).exitCode === 0;
			if (made) await sh("chown", ["-h", `${uid}:${OBB_GROUP}`, dir]);
		}
		if (!made && (await w.guard(v.exec("test", ["-L", dir], as))).exitCode === 0) throw new Error(`the game data folder ${dir} is a link`);
		for (const g of game) {
			await sh("mv", ["-T", `${OBB_STAGE}/${g.name}`, `${dir}/${g.name}`]);
			moved.push(`${dir}/${g.name}`);
		}
		await sh("rm", ["-rf", OBB_STAGE]);
	} catch (e) {
		w.stop();
		if (!(e instanceof Idle)) running?.kill("KILL"); // an idle end killed it already
		const root = { user: OBB_USER };
		let also = await cleanup(v, "remove the staging folder", "rm", ["-rf", OBB_STAGE], root);
		if (moved.length) also += await cleanup(v, "remove the game data", "rm", ["-f", ...moved], root);
		if (made) also += await cleanup(v, `remove the folder ${dir}`, "rmdir", [dir], root);
		const message = e instanceof Idle ? `no progress from Android for ${limitMs / 1000} s; the copy was stopped` : (e as Error).message;
		throw also || e instanceof Idle ? new Error(message + also) : e;
	} finally {
		w.stop();
	}
}

/** One plain sentence for Android's reason in a bundle's session: a part that does not parse is a part, not "the file". */
const sessionReason = (reason: string) =>
	/^INSTALL_PARSE_FAILED_/.test(reason.trim()) ? "A part of this bundle is not a complete, signed APK." : plainReason(reason);

/**
 * Installs a bundle's parts in one Android install session; resolves to the commit's output. `say` gets the progress
 * line without the file's head, and while bytes go the parts' bytes sent so far. Android's install-write answers Success
 * with the declared size even when fewer bytes came, so the page counts what it sends and abandons the session when a
 * part's count is not its size.
 */
export async function installSession(v: KernelHandle, file: Blob, plan: BundlePlan, r: ApkRun, say: (m: string, sent?: number) => void, limitMs = IDLE_MS): Promise<string> {
	let running: Subprocess | undefined, before = 0;
	const w = idleWatch(limitMs, () => running?.kill("KILL"));
	const since = () => `${s(performance.now() - r.at)} s`;
	const outText = (x: ExecResult) => `${x.stdout}${x.stderr}`.trim();
	const run = async (args: string[]) => {
		const x = await w.guard(v.exec("cmd", ["package", ...args], { signal: w.signal }));
		w.arm();
		return x;
	};
	const writePart = async (id: string, i: number, part: BundlePlan["parts"][number]) => {
		const entry: ZipEntry = part.entry;
		r.sending ??= Math.round(performance.now());
		const stream = await w.guard(openEntry(file, entry, part.file));
		const p = running = await w.guard(v.spawn("cmd", ["package", "install-write", "-S", String(entry.size), id, part.name, "-"], { pty: false }));
		w.arm();
		const out = readText(p.stdout), err = readText(p.stderr);
		out.catch(() => {});
		err.catch(() => {});
		let sent = 0;
		const head = `part ${i + 1} of ${plan.parts.length} (${part.file}): sending `;
		const line = () => say(`${head}${MiB(sent)} of ${MiB(entry.size)} MiB to Android (${since()})`, before + sent);
		line();
		let shown = performance.now();
		// EPIPE: Android stopped reading (it refused the part), and its answer says why. Any other error is the
		// browser's: the part could not be read.
		try {
			sent = await w.guard(pipeCounted(stream, p.stdin, entry.size, (n) => {
				sent = n;
				w.arm();
				const now = performance.now();
				if (now - shown > 250) {
					shown = now;
					line();
				}
			}));
		} catch (e) {
			throw e instanceof TooLong ? tooLong(part.file, entry.size) : e instanceof Idle ? e : new Error(`the browser could not read ${part.file} ${(e as Error).message}`);
		}
		// The part's last bytes, which the 250 ms steps skip.
		line();
		const [stdout, stderr] = await w.guard(Promise.all([out, err]));
		const end = await w.guard(p.ended);
		w.arm();
		running = undefined;
		const answer = `${stdout}${stderr}`.trim();
		if (end.type !== "exit" || end.code !== 0 || !/^Success/m.test(stdout))
			throw new Error(answer ? sessionReason(androidReason(answer)) : `cmd package install-write ended: ${JSON.stringify(end)}`);
		if (sent !== entry.size) throw new Error(`the file is damaged: ${part.file} holds ${sent} bytes, and its directory says ${entry.size}`);
		before += sent;
	};
	let id: string | undefined;
	let committed = false;
	try {
		w.arm();
		const created = await run(["install-create", "-r", "-g", "-S", String(plan.partBytes)]);
		const made = outText(created);
		if (created.exitCode !== 0) throw new Error(sessionReason(androidReason(made)));
		id = /Success: created install session \[(\d+)\]/.exec(created.stdout)?.[1];
		if (!id) throw new Error(`Android gave no install session: ${made}`);
		for (const [i, part] of plan.parts.entries()) await writePart(id, i, part);
		r.sent = Math.round(performance.now());
		say(`sent ${plan.parts.length} part${plan.parts.length === 1 ? "" : "s"} in ${s(r.sent - r.sending!)} s; installing (${since()})`);
		committed = true;
		const done = await run(["install-commit", id]);
		const text = outText(done);
		if (done.exitCode !== 0 || !/^Success/m.test(done.stdout)) throw new Error(sessionReason(androidReason(text)));
		return text;
	} catch (e) {
		w.stop();
		if (!(e instanceof Idle)) running?.kill("KILL");
		const also = id && !committed ? await cleanup(v, `end install session ${id}`, "cmd", ["package", "install-abandon", id]) : "";
		const message = e instanceof Idle ? `no progress from Android for ${limitMs / 1000} s; the install was stopped` : (e as Error).message;
		throw also || e instanceof Idle ? new Error(message + also) : e;
	} finally {
		w.stop();
	}
}

export function apkInstall(o: Options) {
	const runs: ApkRun[] = [];
	let vm: KernelHandle | undefined;
	let current: ApkRun | undefined;
	/** Why no Android will run on this visit (never()), so no "try again". */
	let neverWhy: string | undefined;

	const since = (r: ApkRun) => `${s(performance.now() - r.at)} s`;
	/** The progress last told to setBusy: the share of the install's bytes sent, null while none are. */
	let told: number | null = null;
	/** The install's row, and the bytes it sends: the file, or a bundle's parts and game data. */
	let row: TransferHandle | undefined, bytes = 0;
	/** The status line; for the install that runs, its progress too (`sent` bytes: none, the default, as while Android installs). */
	const show = (r: ApkRun, m: string, sent: number | null = null) => {
		o.status("apk", `${r.file} (${size(r.size)}): ${m}`);
		if (r !== current) return;
		if (sent !== null) row?.progress(sent, bytes);
		const share = sent === null || !bytes ? null : sent / bytes;
		if (share === told) return;
		told = share;
		o.setBusy(true, "Installing…", share);
	};

	async function send(v: KernelHandle, file: File, r: ApkRun): Promise<string> {
		r.sending = Math.round(performance.now());
		const p: Subprocess = await v.spawn("cmd", ["package", "install", "-g", "-S", String(file.size)], { pty: false });
		let timedOut = false;
		const timer = setTimeout(() => {
			timedOut = true;
			p.kill("KILL");
		}, INSTALL_TIMEOUT_MS);
		try {
			const out = readText(p.stdout), err = readText(p.stderr);
			let sent = 0, shown = -Infinity; // the first chunk always shows
			const counted = file.stream().pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
				transform(c, ctl) {
					sent += c.length;
					const now = performance.now();
					if (now - shown > 250) {
						shown = now;
						show(r, `sending ${MiB(sent)} of ${MiB(file.size)} MiB to Android (${since(r)})`, sent);
					}
					ctl.enqueue(c);
				},
			}));
			// EPIPE: Android stopped reading early (it refused the file), and its answer says why. Any other
			// error is the browser's: the file could not be read (Android then gets a short file).
			let readError = "";
			const piped = await counted.pipeTo(p.stdin).then(() => true, (e: unknown) => {
				if ((e as { code?: unknown }).code !== "EPIPE") readError = `the browser could not read the file after ${MiB(sent)} MiB: ${(e as Error).message}`;
				o.log(`[apk] ${r.file}: the send stopped after ${MiB(sent)} MiB: ${(e as Error).message}`);
				return false;
			});
			r.sent = Math.round(performance.now());
			// The last bytes' line (the 250 ms steps skip it), so Install APK's line is full while Android installs.
			if (piped) show(r, `sending ${MiB(file.size)} of ${MiB(file.size)} MiB to Android (${since(r)})`, file.size);
			show(r, `${piped ? `sent in ${s(r.sent - r.sending)} s` : readError || `Android stopped reading after ${MiB(sent)} MiB`}; installing (${since(r)})`);
			const [stdout, stderr] = await Promise.all([out, err]);
			const end = await p.ended;
			if (timedOut) throw new Error(`no answer from Android within ${INSTALL_TIMEOUT_MS / 1000} s (cmd package install was killed)`);
			r.android = `${stdout}${stderr}`.trim();
			if (end.type === "exit" && end.code === 0 && /^Success/m.test(stdout)) return r.android;
			const reason = r.android ? plainReason(androidReason(r.android)) : `cmd package install ended: ${JSON.stringify(end)}`;
			throw new Error(readError ? `${readError} (Android: ${reason})` : reason);
		} finally {
			clearTimeout(timer);
		}
	}

	function refuse(r: ApkRun, why: string, busy = false): ApkRun {
		r.result = "refused";
		if (busy) r.busy = true;
		r.message = `${r.file}: refused, ${why}`;
		o.status("apk refused", `${r.message} (at ${s(r.at)} s)`);
		o.log(`[apk] ${r.message}`);
		return r;
	}

	async function install(file: File, via: ApkRun["via"], signal?: AbortSignal): Promise<ApkRun> {
		const r: ApkRun = { file: file.name, size: file.size, via, result: "running", at: Math.round(performance.now()) };
		runs.push(r);
		if (current) return refuse(r, `one install at a time (${current.file} is installing); try again when it is done`, true);
		const busy = o.busy?.();
		if (busy) return refuse(r, busy, true);
		if (!vm) {
			r.result = "failed";
			r.message = neverWhy ? `no Android runs on this visit (${neverWhy}), so there is nothing to install into` :
				"Android is not ready yet (the restore or boot still runs): try again once the home screen shows";
			show(r, r.message);
			return r;
		}
		const v = vm;
		current = r;
		told = null;
		bytes = file.size;
		o.setBusy(true, "Installing…", null);
		row = o.transfer?.({ dir: "in", name: file.name, total: bytes });
		try {
			show(r, `reading the installed packages (${since(r)})`);
			// What the file is comes from its zip directory. A .apk the reader cannot read goes the plain way (Android answers).
			let entries: ZipEntry[] | undefined;
			try {
				entries = await zipDirectory(file);
			} catch (e) {
				if (!(e instanceof ZipDamaged)) throw e;
				if (!/\.apk$/i.test(file.name)) {
					// A file that is no zip and names no bundle is no app file at all.
					if (e.message === NOT_ZIP && !/\.(apks|xapk|apkm)$/i.test(file.name)) throw new Refusal(REFUSE_UNKNOWN);
					throw new Refusal(damaged(e.message));
				}
			}
			const kind = entries ? kindOf(entries.map((x) => x.name)) : "apk";
			r.format = kind;
			const plan = kind === "apk" ? undefined : await bundlePlan(file, entries!, kind);
			if (plan) {
				r.parts = plan.parts.map((x) => x.file);
				r.left = [...plan.left];
				o.log(`[apk] ${r.file}: ${kind}, ${plan.parts.length} parts, left out: ${plan.left.join(", ") || "none"}`);
			}
			if (plan?.game.length) {
				const need = plan.partBytes + plan.gameBytes, free = await freeBytes(v);
				if (need > free) throw new Refusal(gameNoRoom(need, free));
			}
			// The install goes on either way; the visitor is told when the phone can no longer be saved.
			const blocks = o.dataBlocks?.(v);
			if (blocks !== undefined) {
				const after = saveRoomAfter(blocks, plan ? plan.partBytes + plan.gameBytes : file.size);
				if (after > DATA_RAW_MAX) {
					r.saveRoom = after;
					// A phone already over the limit cannot be saved by removing this app.
					const text = saveRoomLost(after, DATA_RAW_MAX, saveRoomAfter(blocks, 0) <= DATA_RAW_MAX);
					o.status("apk room", text);
					o.log(`[apk] ${r.file}: ${text}`);
				}
			}
			const before = await codePaths(v);
			// The bar goes over all the bytes the install sends: the parts, then any game data after Android installed them.
			bytes = plan ? plan.partBytes + plan.gameBytes : file.size;
			row?.progress(0, bytes);
			if (plan) r.android = await installSession(v, file, plan, r, (m, sent) => show(r, m, sent ?? null));
			else await send(v, file, r);
			r.installed = Math.round(performance.now());
			const after = await codePaths(v);
			const changed = [...after].filter(([pkg, path]) => before.get(pkg) !== path).map(([pkg]) => pkg);
			if (!changed.length) throw new Error("Android said Success, but no package has a new code path (which app is it?)");
			if (changed.length > 1) o.log(`[apk] ${r.file}: more than one package changed: ${changed.join(", ")}`);
			const pkg = r.pkg = changed[0]!;
			if (!/^[\w.]+$/.test(pkg)) throw new Error(`an unexpected package name: ${JSON.stringify(pkg)}`);
			o.installed?.(pkg);
			if (plan?.game.length) {
				if (pkg !== plan.pkg) throw new Error(`installed ${pkg}, but its game data was not copied: the bundle's manifest.json names ${plan.pkg}, and Android installed ${pkg}`);
				try {
					await writeGameData(v, file, plan.game, pkg, r, (m, sent) => show(r, m, sent === undefined ? null : plan.partBytes + sent));
				} catch (e) {
					throw new Error(`installed ${pkg}, but its game data was not copied: ${(e as Error).message}`);
				}
				r.gameBytes = plan.gameBytes;
			}
			// An agent's call that ended (a pause, Stop, a lost link) opens nothing.
			const notOpened = () => {
				r.result = "installed";
				r.message = `installed ${pkg} in ${s(r.installed! - r.at)} s; not opened: the AI's call ended first`;
				show(r, r.message);
				return r;
			};
			if (signal?.aborted) return notOpened();
			show(r, `installed ${pkg} in ${s(r.installed - r.at)} s; looking for its launcher activity (${since(r)})`);
			let state: string | undefined;
			try {
				state = (await launchActivity(v, pkg, {
					signal,
					found: (comp) => {
						r.activity = comp;
						show(r, `installed ${pkg} in ${s(r.installed! - r.at)} s; opening ${comp} (${since(r)})`);
					},
					started: (out) => void (r.launch = out),
				})).state;
			} catch (e) {
				if (signal?.aborted) return notOpened();
				if (!(e instanceof NoLauncher)) throw e;
				r.result = "no-icon";
				r.message = `installed ${pkg} in ${s(r.installed - r.at)} s; it has no app icon (no launcher activity), so there is nothing to open`;
				show(r, r.message);
				return r;
			}
			r.opened = Math.round(performance.now());
			r.result = "opened";
			r.message = `opened ${pkg} ${s(r.opened - r.at)} s after the ${via === "drop" ? "drop" : via === "agent" ? "file" : "pick"} (sent in ${s(r.sent! - r.sending!)} s, ` +
				`installed at ${s(r.installed - r.at)} s${state ? `, ${state.toLowerCase()} start` : ""})`;
			show(r, r.message);
		} catch (e) {
			// The line says what the install does to the save; one that did not happen leaves no line.
			if (!r.installed && r.saveRoom !== undefined) {
				o.status("apk room", null);
				r.saveRoom = undefined;
			}
			if (e instanceof Refusal) {
				o.status("apk", null);
				refuse(r, `${e.message} See "Will my app work?"`);
				o.explain?.();
				return r;
			}
			r.result = "failed";
			r.message = `failed after ${since(r)}: ${(e as Error).message}`;
			show(r, r.message);
			o.explain?.();
		} finally {
			o.log(`[apk] ${r.file}: ${r.result}: ${r.message ?? ""}`);
			current = undefined;
			row?.end(APK_ROW_END[r.result]);
			row = undefined;
			o.setBusy(false, "Install APK");
		}
		return r;
	}

	function take(files: ArrayLike<File> | null | undefined, via: ApkRun["via"]) {
		if (!files?.length) return;
		if (files.length === 1 && o.saveFile && isSaveFile(files[0]!.name)) return o.saveFile(files[0]!);
		if (files.length > 1) {
			o.status("apk refused", `${files.length} files: drop or pick one APK at a time (at ${s(performance.now())} s)`);
			return;
		}
		o.onTake?.();
		void install(files[0]!, via);
	}

	// Files only; a drop outside the zone does nothing (and does not open the file in the tab). With `files` set, the
	// whole page takes a drop and routes it by its target, else by file kind.
	const hasFiles = (e: DragEvent) => !!e.dataTransfer?.types.includes("Files");
	const inZone = (e: DragEvent) => e.target instanceof Node && o.zone.contains(e.target);
	const at = (e: DragEvent) => o.targetAt?.(e.target) ?? null;
	/** The stage target under the pointer, lit while the drag is there; the Files panel's drop area lights none. */
	const lit = (e: DragEvent): DropTarget | "page" => {
		const a = at(e);
		return a === "files" || a === null ? "page" : a;
	};
	/** The targets the drag shows, from its items as it entered (they stay one drag's). */
	let targets = dragTargets({});
	const watch = o.drag && dragWatch((over) => o.drag!(over && { targets, at: over === "page" ? null : over }));
	document.addEventListener("dragenter", (e) => {
		if (!hasFiles(e)) return;
		targets = dragTargets(e.dataTransfer!);
		watch?.enter(lit(e));
	});
	document.addEventListener("dragover", (e) => {
		if (!hasFiles(e)) return;
		e.preventDefault();
		const accepts = o.files ? true : inZone(e);
		e.dataTransfer!.dropEffect = accepts ? "copy" : "none";
		watch?.over(lit(e));
	});
	document.addEventListener("dragleave", () => watch?.leave());
	document.addEventListener("drop", (e) => {
		if (!hasFiles(e)) return;
		e.preventDefault();
		const where = at(e), target = where === "files" ? "download" : where;
		watch?.dropped();
		if (!o.files) {
			if (inZone(e)) take(e.dataTransfer?.files, "drop");
			return;
		}
		const items = dropItems(e.dataTransfer!);
		const files = items.filter((x) => !x.dir).map((x) => x.file), folders = items.length - files.length;
		// Add to Download: every file goes in. Install the app: the drop's files go to the install path, as a pick's do.
		// Outside a target, today's default: the app files to the install path (a saved phone's file to its load), the rest in.
		const route = routeDrop(target, files);
		const { app, other } = route === "download" || route === "refuse" ? { app: [], other: files }
			: route === "install" && target !== "install" ? splitDrop(items) : { app: files, other: [] };
		if (app.length) take(app, "drop");
		if (other.length || folders) o.files(other, folders, target !== null);
	});
	o.input.addEventListener("change", () => {
		take(o.input.files, "button");
		o.input.value = "";
	});

	return {
		runs,
		/** The machine to install into, once it serves exec (once Android's boot completed, at once after a restore). */
		ready(v: KernelHandle) {
			vm = v;
		},
		/** No machine will come on this visit (the page cannot run Android here): why, for a file dropped anyway. */
		never(why: string) {
			neverWhy = why;
		},
		/** The agent's install: the drop's checks and steps for one file, without the person's-input hook (that is take()'s); once signal aborts, nothing opens. */
		installFile: (file: File, o: { signal?: AbortSignal } = {}): Promise<ApkRun> => install(file, "agent", o.signal),
		launchActivity,
		/** The file an install runs for now, else undefined: a change of CPUs waits for it (android-cpus.ts). */
		installing: (): string | undefined => current?.file,
	};
}
