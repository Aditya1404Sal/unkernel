// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The android page's APK install: a file dropped on the phone (the screen and its buttons) or picked
// with "Install APK" is installed into the running Android and opened, through the guest's tty server
// (kwbox tty: vm.spawn and vm.exec, as root):
//   1. the code path of every package (cmd package list packages -f), to tell afterwards which
//      package the install made or replaced: every install gets a new code path, an update too;
//   2. cmd package install -g -S <size>, the file on its stdin as a stream: File.stream() piped
//      into the program's stdin, paced by the guest's vsock credit, so the page holds a chunk or
//      two of the file, never all of it;
//   3. the package whose code path changed, and its launcher activity (cmd package
//      resolve-activity --brief, MAIN and LAUNCHER): none means "installed, it has no app icon";
//   4. cmd activity start-activity -W on it, as the launcher would start it.
// The status line `apk` shows each stage, and Android's own text when the install fails (the
// Failure [...] of cmd package install). One install at a time: a file that comes while one runs
// is refused, with a message (`apk refused`), and so is one that comes while the page says it may not
// start one (`busy`: a Save runs). A drop anywhere else on the page is swallowed, so the browser
// never navigates away from the running Android to show the file. The page is told when an install
// starts and ends (`setBusy`, for its Install APK button), and wires that button's click to the
// file input. installing() names the file of the install that runs, which the page's change of
// CPUs waits for. One saved phone's file (.wasmdroid, wasmdroid-file.ts) dropped or picked alone
// is no APK: it goes to the page's load (`saveFile`).
// Every attempt is recorded in `runs` (times in ms on the page clock, performance.now()).
import type { KernelHandle } from "../../js/core/instance.ts";
import type { Subprocess } from "../../js/core/tty.ts";
import { isSaveFile } from "./wasmdroid-file.ts";

export interface ApkRun {
	file: string;
	size: number;
	via: "drop" | "button";
	/** running, then opened, no-icon (installed, no launcher activity), failed, or refused (another install ran, or busy). */
	result: "running" | "opened" | "no-icon" | "failed" | "refused";
	/** When the file came (the drop or the pick), when the send started, and when each stage ended. */
	at: number;
	sending?: number;
	sent?: number;
	installed?: number;
	opened?: number;
	/** The package the install made or replaced, and its launcher activity. */
	pkg?: string;
	activity?: string;
	/** What Android printed: install, then start-activity. */
	android?: string;
	launch?: string;
	/** The message the status line shows at the end. */
	message?: string;
}

interface Options {
	/** Where a drop installs (the phone column). */
	zone: HTMLElement;
	/** An install runs (busy, "Installing…") or ended (not busy, "Install APK"): the Install APK button's state and label. */
	setBusy: (busy: boolean, label: string) => void;
	/** The file input a pick comes from (its change event). */
	input: HTMLInputElement;
	status: (key: string, value: string) => void;
	log: (m: string) => void;
	/** Why no install may start now (a Save runs), with what to do instead; undefined when one may. */
	busy?: () => string | undefined;
	/** Opens the "Will my app work?" panel (#apk-panel), for a refused bundle or a failed install. */
	explain?: () => void;
	/** Where one saved phone's file (a .wasmdroid, dropped or picked alone) goes instead of an install: the page's load. */
	saveFile?: (f: File) => void;
}

const INSTALL_TIMEOUT_MS = 600_000;
const EXEC_TIMEOUT_MS = 120_000;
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

async function readText(stream: ReadableStream<Uint8Array>): Promise<string> {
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

const BUNDLE = "This file is not a complete, signed APK. Split bundles (.apks, .xapk, .aab) do not work.";

/** One plain sentence for Android's reason (androidReason's text). */
export function plainReason(reason: string): string {
	const code = /^(INSTALL_[A-Z_]+)/.exec(reason.trim())?.[1] ?? "";
	if (code.startsWith("INSTALL_PARSE_FAILED_")) return BUNDLE;
	switch (code) {
		case "INSTALL_FAILED_NO_MATCHING_ABIS": return "This app has no version for 64-bit ARM phones.";
		case "INSTALL_FAILED_MISSING_SHARED_LIBRARY": return "This app needs a system library this phone does not have (often Google Play services).";
		case "INSTALL_FAILED_OLDER_SDK": return "This app needs a newer Android version.";
		case "INSTALL_FAILED_INSUFFICIENT_STORAGE": return "The phone has no room for this app.";
		case "INSTALL_FAILED_UPDATE_INCOMPATIBLE": return "A different version of this app with another signature is installed.";
		case "INSTALL_FAILED_VERSION_DOWNGRADE": return "A newer version of this app is already installed.";
		default: return `Android refused this app: ${reason.trim()}.`;
	}
}

/** The refusal for a split bundle, by file name (checked before any install), else null. */
export function bundleRefusal(fileName: string): string | null {
	return /\.(apks|xapk|aab)$/i.test(fileName) ? BUNDLE : null;
}

export function apkInstall(o: Options) {
	const runs: ApkRun[] = [];
	let vm: KernelHandle | undefined;
	let current: ApkRun | undefined;
	/** Why no Android will run on this visit (never()), so no "try again". */
	let neverWhy: string | undefined;

	const since = (r: ApkRun) => `${s(performance.now() - r.at)} s`;
	const show = (r: ApkRun, m: string) => o.status("apk", `${r.file} (${size(r.size)}): ${m}`);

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
			let sent = 0, shown = 0;
			const counted = file.stream().pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
				transform(c, ctl) {
					sent += c.length;
					const now = performance.now();
					if (now - shown > 250) {
						shown = now;
						show(r, `sending ${MiB(sent)} of ${MiB(file.size)} MiB to Android (${since(r)})`);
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

	function refuse(r: ApkRun, why: string) {
		r.result = "refused";
		r.message = `${r.file}: refused, ${why}`;
		o.status("apk refused", `${r.message} (at ${s(r.at)} s)`);
		o.log(`[apk] ${r.message}`);
	}

	async function install(file: File, via: ApkRun["via"]) {
		const r: ApkRun = { file: file.name, size: file.size, via, result: "running", at: Math.round(performance.now()) };
		runs.push(r);
		const bundle = bundleRefusal(file.name);
		if (bundle) {
			refuse(r, `${bundle} See "Will my app work?"`);
			o.explain?.();
			return;
		}
		if (current) return refuse(r, `one install at a time (${current.file} is installing); try again when it is done`);
		const busy = o.busy?.();
		if (busy) return refuse(r, busy);
		if (!vm) {
			r.result = "failed";
			r.message = neverWhy ? `no Android runs on this visit (${neverWhy}), so there is nothing to install into` :
				"Android is not ready yet (the restore or boot still runs): try again once the home screen shows";
			show(r, r.message);
			return;
		}
		const v = vm;
		current = r;
		o.setBusy(true, "Installing…");
		try {
			show(r, `reading the installed packages (${since(r)})`);
			const before = await codePaths(v);
			await send(v, file, r);
			r.installed = Math.round(performance.now());
			const after = await codePaths(v);
			const changed = [...after].filter(([pkg, path]) => before.get(pkg) !== path).map(([pkg]) => pkg);
			if (!changed.length) throw new Error("Android said Success, but no package has a new code path (which app is it?)");
			if (changed.length > 1) o.log(`[apk] ${r.file}: more than one package changed: ${changed.join(", ")}`);
			const pkg = r.pkg = changed[0]!;
			if (!/^[\w.]+$/.test(pkg)) throw new Error(`an unexpected package name: ${JSON.stringify(pkg)}`);
			show(r, `installed ${pkg} in ${s(r.installed - r.at)} s; looking for its launcher activity (${since(r)})`);
			const ra = await v.exec("cmd", ["package", "resolve-activity", "--brief", "-a", "android.intent.action.MAIN",
				"-c", "android.intent.category.LAUNCHER", pkg], { signal: AbortSignal.timeout(EXEC_TIMEOUT_MS) });
			const comp = ra.stdout.trim().split("\n").at(-1)?.trim() ?? "";
			if (!/^[\w.]+\/[\w.$]+$/.test(comp) && !/No activity found/.test(ra.stdout))
				throw new Error(`installed ${pkg}, but resolve-activity said: ${`${ra.stdout}${ra.stderr}`.trim() || `exit ${ra.exitCode}`}`);
			if (!/^[\w.]+\/[\w.$]+$/.test(comp)) {
				r.result = "no-icon";
				r.message = `installed ${pkg} in ${s(r.installed - r.at)} s; it has no app icon (no launcher activity), so there is nothing to open`;
				show(r, r.message);
				return;
			}
			r.activity = comp;
			show(r, `installed ${pkg} in ${s(r.installed - r.at)} s; opening ${comp} (${since(r)})`);
			const st = await v.exec("cmd", ["activity", "start-activity", "-W", "-a", "android.intent.action.MAIN",
				"-c", "android.intent.category.LAUNCHER", "-n", comp], { signal: AbortSignal.timeout(EXEC_TIMEOUT_MS) });
			r.launch = `${st.stdout}${st.stderr}`.trim();
			const ok = /^Status: ok$/m.test(st.stdout);
			if (!ok) throw new Error(`installed ${pkg}, but it did not open: ${r.launch || `exit ${st.exitCode}`}`);
			r.opened = Math.round(performance.now());
			r.result = "opened";
			const state = /^LaunchState: (\w+)/m.exec(st.stdout)?.[1];
			r.message = `opened ${pkg} ${s(r.opened - r.at)} s after the ${via === "drop" ? "drop" : "pick"} (sent in ${s(r.sent! - r.sending!)} s, ` +
				`installed at ${s(r.installed - r.at)} s${state ? `, ${state.toLowerCase()} start` : ""})`;
			show(r, r.message);
		} catch (e) {
			r.result = "failed";
			r.message = `failed after ${since(r)}: ${(e as Error).message}`;
			show(r, r.message);
			o.explain?.();
		} finally {
			o.log(`[apk] ${r.file}: ${r.result}: ${r.message ?? ""}`);
			current = undefined;
			o.setBusy(false, "Install APK");
		}
	}

	function take(files: FileList | null | undefined, via: ApkRun["via"]) {
		if (!files?.length) return;
		if (files.length === 1 && o.saveFile && isSaveFile(files[0]!.name)) return o.saveFile(files[0]!);
		if (files.length > 1) {
			o.status("apk refused", `${files.length} files: drop or pick one APK at a time (at ${s(performance.now())} s)`);
			return;
		}
		void install(files[0]!, via);
	}

	// Files only; a drop outside the zone does nothing (and does not open the file in the tab).
	const hasFiles = (e: DragEvent) => !!e.dataTransfer?.types.includes("Files");
	const inZone = (e: DragEvent) => e.target instanceof Node && o.zone.contains(e.target);
	document.addEventListener("dragover", (e) => {
		if (!hasFiles(e)) return;
		e.preventDefault();
		e.dataTransfer!.dropEffect = inZone(e) ? "copy" : "none";
		o.zone.classList.toggle("drop", inZone(e));
	});
	document.addEventListener("dragleave", (e) => {
		if (!e.relatedTarget || !(e.relatedTarget instanceof Node) || !o.zone.contains(e.relatedTarget)) o.zone.classList.remove("drop");
	});
	document.addEventListener("drop", (e) => {
		if (!hasFiles(e)) return;
		e.preventDefault();
		o.zone.classList.remove("drop");
		if (inZone(e)) take(e.dataTransfer?.files, "drop");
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
		/** The file an install runs for now, else undefined: a change of CPUs waits for it (android-cpus.ts). */
		installing: (): string | undefined => current?.file,
	};
}
