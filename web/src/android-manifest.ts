// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The android page's rules (android.ts), with no DOM: nothing here reads the document, the page's `location` or
// WebGL, so web/test/android-manifest.test.ts runs it in Node. The page boots LineageOS on what it serves
// (virtual:unkernel-android, web/scripts/kernel.ts androidSource(): the kernel's android variant, the LineageOS image
// and the SHA-256s of the GL renderer it loads; Served), in GPU mode only: startOf picks how a visit starts (no
// WebGL2, or nothing served: a message; ?restore=: a restore; else a fresh boot). A snapshot's manifest
// (manifest.json, the Save button's: android-gpu.ts GpuManifest) names the snapshot and the data disk, beside it; the
// kernel, the image and the renderer are always the page's own, so planOf refuses a manifest of another kernel
// build, image or renderer, or of another network, before anything is downloaded. Here also: the restore link's
// rules (manifestUrlOf, fetchManifest: http(s) on the page's origin, never a redirect), the snapshot against its
// manifest after the download (snapshotMismatch), an image's size (sizeMismatch), why a restore failed (notRestored)
// and whether it is tried once more (retriesOf), the check of a restored machine's screen (screenSample, visibleFor,
// screenCheck, screenFailStatus), a refused save's reason in plain words (saveRefusalText), Android's night mode for
// the visitor (nightOf, setNight), and how Android is made quiet for a snapshot and woken after it (quietForSnapshot,
// wakeAfterSnapshot; after a restore wakeAfterRestore: SCANOUT_WAKE, then NETWORK_RENEW).
import type { KernelHandle } from "../../js/core/instance.ts";
import { BootError } from "../../js/core/load.ts";
import { GpuRestoreError } from "../../js/core/snapshot.ts";
import type { ExecResult } from "../../js/core/tty.ts";
import type { WorkerKernel } from "../../js/core/worker-host.ts";

export const MiB = (n: number) => (n / 1048576).toFixed(1);
/** A SHA-256 (hex) shortened for a message. */
export const short = (h: string | undefined) => `${String(h).slice(0, 12)}…`;
/** An error's first line, for a one-line reason. */
export const firstLine = (e: unknown) => String((e as Error)?.message ?? e).split("\n")[0]!;

/**
 * `url`, fetched (with `signal`, which also ends the body's download): an Error unless it answers 2xx. A file a
 * manifest names (`what`: the snapshot, the data disk) that answers 4xx is not there for this page, and another try
 * would get the same: a NotRestored "manifest", not tried again (retriesOf); but 408 and 429, which may pass later.
 */
export async function fetchOk(url: URL, what = "", signal?: AbortSignal): Promise<Response> {
	const r = await fetch(url, signal ? { signal } : undefined);
	if (r.ok) return r;
	const why = `${url.pathname}: HTTP ${r.status}`;
	if (what && r.status >= 400 && r.status < 500 && r.status !== 408 && r.status !== 429) throw new NotRestored("manifest", `the manifest's ${what} ${why}`);
	throw new Error(why);
}

/**
 * The restore's downloads together: `others` (the kernel, the data disk) and `main` (the snapshot, given a signal that
 * aborts once one of `others` fails, so the largest download stops when it can no longer be used). Everything settles
 * before this does (the data disk's import is never left running); resolves to main's value, else rejects with the
 * first failure in the order `others`, then main.
 */
export async function alongside<T>(others: Array<Promise<unknown>>, main: (signal: AbortSignal) => Promise<T>): Promise<T> {
	const stop = new AbortController();
	const watched = others.map((p) => p.catch((e: unknown) => {
		stop.abort(e);
		throw e;
	}));
	const all = await Promise.allSettled([...watched, Promise.resolve().then(() => main(stop.signal))]);
	const failed = all.find((r): r is PromiseRejectedResult => r.status === "rejected");
	if (failed) throw failed.reason;
	return (all.at(-1) as PromiseFulfilledResult<T>).value;
}

/** SHA-256 in hex. */
export async function sha256Hex(data: ArrayBuffer | Uint8Array<ArrayBuffer> | Blob): Promise<string> {
	const buf = data instanceof Blob ? await data.arrayBuffer() : data;
	return [...new Uint8Array(await crypto.subtle.digest("SHA-256", buf))].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** A file with its size and SHA-256 (hex): one a manifest names, relative to it, or one the page serves. */
export type ManifestFile = { file: string; size: number; sha256: string };

/**
 * What this page serves (virtual:unkernel-android): the kernel's android variant (a bundle with its SMP patch; its
 * build id is the #id of its banner), the LineageOS image (read lazily; its SHA-256 is what a snapshot records of
 * it), and the GL renderer the page loads (virgl.wasm and its glue virgl.mjs, by SHA-256). URLs are relative to the
 * page.
 */
export interface Served {
	kernel: { url: string; size: number; sha256: string; buildId: string };
	distro: { url: string; size: number; sha256: string; imageId: string | null };
	gl: { virgl: ManifestFile; glue: { file: string; sha256: string } };
}

/** A snapshot's gpu part: the session's renderer and GLES line, the renderer module it ran, the timings, the display. */
export interface GpuManifestPart {
	/** The capset profile of a snapshot session (gl: { snapshots: true }). */
	profile: 1;
	/** The saving browser's WebGL2 implementation, and the guest's GLES line. */
	renderer: string;
	guestGles: string;
	/** The GL renderer the session ran (the page's own: Served.gl), not beside the manifest. */
	virgl: ManifestFile;
	glue: { file: string; sha256: string };
	/** The link opened to the home screen line, and the save (the click to the files made), in ms. */
	timings: { homeMs: number; saveMs: number };
	/** How the guest's screen reaches the page: Android's composer page-flips on the virtio-gpu scanout. */
	display: "scanout";
}

/** The format of a snapshot's manifest (the Save button's): the only one planOf takes. */
export const SNAPSHOT_FORMAT = "unkernel-android-snapshot 1";

/** A snapshot's manifest as the page reads it (the Save button's GpuManifest, android-gpu.ts). */
export interface Manifest {
	/** SNAPSHOT_FORMAT. */
	format?: string;
	/** The kernel's banner (its linux_banner): its #id is the kernel build the snapshot needs (buildIdOf). */
	fingerprint: string; cpus: number; memoryMiB: number;
	/** The kernel the session booted (the page's own then): a record, never fetched. */
	kernel?: ManifestFile;
	/**
	 * `sha256` is the producer's: the save writes it and the tooling that keeps a set checks it. The page does not hash
	 * the snapshot (it decodes it as it downloads); gzip's CRC and the snapshot's own checks refuse a damaged one.
	 */
	snapshot: { file: string; encoding: "gzip" | "none"; size: number; rawSize: number; sha256?: string };
	data: ManifestFile & { name: string; version: string; uid: string; gen: number; diskSize: number; blocks: number };
	/** The image the session booted (the page's own then): its SHA-256 must be the image this page serves. */
	distro: ManifestFile;
	/** The snapshot's devices (the save lists them): networkMismatch reads `network`. */
	devices?: string[];
	gpu: GpuManifestPart;
}

export type Disk = { readonly name: string; readonly version: string };
/** The data disk of every boot and restore (IndexedDB store kwdisk:android-gpu1), new at each fresh boot. */
export const GPU_DATA = { name: "android", version: "gpu1" } as const;

/** What the page restores: the manifest, the URLs of its files (checked: planOf), and the data disk it seeds. */
export interface Plan { m: Manifest; snapshotUrl: URL; dataUrl: URL; disk: Disk }

/**
 * Why a snapshot is not restored here (`kind` for the status and the tests); every one boots LineageOS fresh instead,
 * "allocation" and "failed" only after a second try (retriesOf): "manifest" (the manifest, its link or its files
 * refused), "mismatch" (another kernel build, image, renderer or network than this page's: planOf before the
 * downloads, snapshotMismatch after), "gpu-restore" (the renderer refused the snapshot's GPU state), "allocation"
 * (memory the browser could not allocate), "failed" (anything else).
 */
export class NotRestored extends Error {
	readonly kind: "manifest" | "mismatch" | "gpu-restore" | "allocation" | "failed";
	constructor(kind: NotRestored["kind"], message: string, cause?: unknown) {
		super(message, cause === undefined ? undefined : { cause });
		this.name = "NotRestored";
		this.kind = kind;
	}
}

/** How a visit starts (startOf). */
export type Start =
	| { kind: "no-webgl2"; text: string }
	| { kind: "unserved"; text: string }
	| { kind: "restore"; manifest: URL }
	| { kind: "boot"; instead?: NotRestored };

/**
 * How a visit starts. LineageOS runs in GPU mode only (its apps draw with Mesa's virgl driver, which the renderer runs
 * on this browser's WebGL2): without WebGL2 (`noWebGl2`, probeWebGl2's reason, "" when there is one) nothing runs and
 * the page says so; a page that serves no Android (`served` null, `unserved` why) says that. Else ?restore=
 * (`restore`) restores the manifest it names (manifestUrlOf), or boots fresh when the link is refused (`instead`), and
 * a link without it boots LineageOS fresh.
 */
export function startOf(restore: string | null, noWebGl2: string, served: Served | null, unserved: string, page: URL): Start {
	if (noWebGl2) {
		return { kind: "no-webgl2", text: `LineageOS draws with its GPU on this browser's WebGL2, and this browser gives this page none: ${noWebGl2}. ` +
			"Open it in a browser with WebGL2 and hardware acceleration on (a current Chrome, Edge, Firefox or Safari)." };
	}
	if (!served) return { kind: "unserved", text: `this page serves no Android to boot: ${unserved}` };
	if (restore === null) return { kind: "boot" };
	try {
		return { kind: "restore", manifest: manifestUrlOf(restore, page) };
	} catch (e) {
		return { kind: "boot", instead: notRestored(e) };
	}
}

/** Why a restore failed, as a NotRestored: a renderer's refusal, an allocation, or any other failure ("failed"). */
export function notRestored(e: unknown): NotRestored {
	if (e instanceof NotRestored) return e;
	const msg = firstLine(e);
	if (e instanceof GpuRestoreError || (e as Error)?.name === "GpuRestoreError")
		return new NotRestored("gpu-restore", `the renderer here refused the snapshot's GPU state (${(e as GpuRestoreError).reason ?? msg})`, e);
	if ((e instanceof BootError && e.stage === "memory") || /allocation failed|could not (be )?allocate|out of memory/i.test(msg))
		return new NotRestored("allocation", `this browser could not allocate the machine's memory (${msg})`, e);
	return new NotRestored("failed", `the restore failed (${msg})`, e);
}

/**
 * Whether main() tries a restore that failed (`why`) once more before it boots fresh: memory the browser could not
 * allocate ("allocation") and any other failure ("failed": the snapshot's or the data disk's download, a kernel worker
 * that died) may not happen again, and a second restore takes seconds where a fresh boot takes about a minute. A
 * refused manifest, a snapshot of another build or network ("mismatch") and a renderer that refused the snapshot's GPU
 * state answer the same again.
 */
export function retriesOf(why: NotRestored): boolean {
	return why.kind === "allocation" || why.kind === "failed";
}

/**
 * A refused save's reason (saveGpuSnapshot's) for the status line `save`, in plain words where it has them, else as it
 * is. The renderer refuses a save while a YV12 resource lives (format 163, which no save reads back: kw_snap.c's
 * res_kind), and Android makes one for a video's frames while a player has it open; what the page added after the
 * renderer's code (a wake that failed) stays.
 */
export function saveRefusalText(why: string): string {
	if (!/resource \d+ is in \w+ \(163\), which the profile does not read back/.test(why)) return why;
	const code = "(-95 ENOTSUP)", at = why.indexOf(code);
	return `a video is open: close it, then save${at < 0 ? "" : why.slice(at + code.length)}`;
}

/**
 * The manifest URL of a restore link (?restore=, relative to `page`): an http(s) URL on the page's origin, with no
 * user name or password, else refused before anything is fetched.
 */
export function manifestUrlOf(raw: string, page: URL): URL {
	let u: URL | null = null;
	try {
		u = new URL(raw, page);
	} catch {}
	if (!u || (u.protocol !== "http:" && u.protocol !== "https:") || u.origin !== page.origin || u.username || u.password)
		throw new NotRestored("manifest", `the restore link's manifest ${JSON.stringify(raw)} is not an http(s) URL on this site (${page.origin})`);
	return u;
}

/** The longest wait for a manifest, its answer and its body (ms). */
const MANIFEST_MS = 20000;

/**
 * The manifest at `url` (manifestUrlOf's), and the URL it came from, the base of its files (planOf). A manifest that
 * redirects is refused: its files would be looked for where the redirect pointed. One that has not come within `ms`
 * is an Error, as a failed fetch is.
 */
export async function fetchManifest(url: URL, ms = MANIFEST_MS): Promise<{ m: Manifest; url: URL }> {
	const signal = AbortSignal.timeout(ms);
	const late = (e: unknown) => (signal.aborted ? new Error(`${url.pathname}: no answer within ${ms / 1000} s`, { cause: e }) : e);
	const r = await fetch(url, { redirect: "manual", signal }).catch((e: unknown) => {
		throw late(e);
	});
	// A browser gives a redirect as an opaque response (type "opaqueredirect", status 0); Node gives the 3xx itself.
	if (r.type === "opaqueredirect" || r.redirected || (r.status >= 300 && r.status < 400))
		throw new NotRestored("manifest", `the manifest ${url.pathname} redirects elsewhere: a manifest is read from its own URL only`);
	if (!r.ok) throw new Error(`${url.pathname}: HTTP ${r.status}`);
	const at = new URL(r.url || url.href);
	if (at.origin !== url.origin) throw new NotRestored("manifest", `the manifest ${url.pathname} came from ${at.origin}, not this site`);
	let m: Manifest;
	try {
		m = await r.json() as Manifest;
	} catch (e) {
		if (signal.aborted) throw late(e);
		throw new NotRestored("manifest", `the manifest ${url.pathname} is not JSON (${firstLine(e)})`, e);
	}
	if (typeof m !== "object" || !m || Array.isArray(m)) throw new NotRestored("manifest", `the manifest ${url.pathname} is not a JSON object`);
	return { m, url: at };
}

/** The build id of a kernel banner (a snapshot's fingerprint: `Linux version ... #<id> [SMP] <date>`), "" without one. */
export function buildIdOf(banner: string): string {
	return typeof banner === "string" ? /^Linux version .*?\) #([0-9a-f]+) /.exec(banner)?.[1] ?? "" : "";
}

/**
 * The restore's plan, all before any download: the manifest's snapshot and data disk as URLs (planned), and the
 * refusals of a snapshot that cannot restore on this page ("mismatch", not tried again: buildMismatch,
 * networkMismatch). `net`: this page has a network (?wisp=).
 */
export function planOf(m: Manifest, url: URL, page: URL, served: Served, net: boolean): Plan {
	let p: Plan;
	try {
		p = planned(m, url, page);
	} catch (e) {
		if (e instanceof NotRestored) throw e;
		throw new NotRestored("manifest", `the manifest is not one of this page's (${firstLine(e)})`, e);
	}
	const other = buildMismatch(m, served) ?? networkMismatch(m, net);
	if (other) throw other;
	return p;
}

/**
 * The manifest's own rules. It is of SNAPSHOT_FORMAT (a later format, even with the same field names, is not read as
 * this one), and its machine is one: whole numbers of CPUs and MiB. Its snapshot and data disk must be plain relative
 * names (letters, digits, `._-`, `/` between names; no segment starting with a dot) that resolve under the manifest's
 * own folder (`url`, where it was served from) on `page`'s origin, so a manifest never sends the page elsewhere; the
 * data disk needs a SHA-256 (checked before use: shaMismatch) and is always GPU_DATA, so a manifest never picks another
 * store, such as the user's persistent disk. It is a LineageOS GPU snapshot (capset profile 1, the scanout display)
 * with the build facts buildMismatch compares: a kernel build id, the image's and the renderer's SHA-256s.
 */
function planned(m: Manifest, url: URL, page: URL): Plan {
	if (m.format !== SNAPSHOT_FORMAT)
		throw new NotRestored("manifest", `the manifest's format is ${JSON.stringify(m.format)}, not ${JSON.stringify(SNAPSHOT_FORMAT)}: this page restores only its own Save's`);
	const whole = (n: unknown) => Number.isSafeInteger(n) && (n as number) > 0;
	if (!whole(m.cpus) || !whole(m.memoryMiB))
		throw new NotRestored("manifest", `the manifest's machine is no machine (cpus ${JSON.stringify(m.cpus)}, memoryMiB ${JSON.stringify(m.memoryMiB)})`);
	const base = new URL(".", url);
	const name = (what: string, f: unknown): URL => {
		const ok = typeof f === "string" && /^[A-Za-z0-9_-][A-Za-z0-9._-]*(\/[A-Za-z0-9_-][A-Za-z0-9._-]*)*$/.test(f);
		const u = ok ? new URL(f as string, base) : null;
		if (!u || base.origin !== page.origin || u.origin !== page.origin || !u.pathname.startsWith(base.pathname))
			throw new NotRestored("manifest", `the manifest's ${what} file ${JSON.stringify(f)} is not a name beside it on this site (${base.href})`);
		return u;
	};
	const hex = (what: string, h: unknown) => {
		if (typeof h !== "string" || !/^[0-9a-f]{64}$/.test(h)) throw new NotRestored("manifest", `the manifest gives no SHA-256 for its ${what}`);
	};
	const p: Plan = { m, snapshotUrl: name("snapshot", m.snapshot?.file), dataUrl: name("data disk", m.data?.file), disk: GPU_DATA };
	hex("data disk", m.data.sha256);
	const { name: n, version: v } = m.data;
	if (n !== GPU_DATA.name || v !== GPU_DATA.version)
		throw new NotRestored("manifest", `the manifest names data disk kwdisk:${String(n)}-${String(v)}: a snapshot of this page's is on kwdisk:${GPU_DATA.name}-${GPU_DATA.version}`);
	const g: Partial<GpuManifestPart> | undefined = m.gpu;
	if (g?.display !== "scanout" || g.profile !== 1)
		throw new NotRestored("manifest", `the manifest's gpu part is not a LineageOS snapshot's (display ${JSON.stringify(g?.display)}, capset profile ${g?.profile}): this page restores only its own Save's`);
	hex("image", m.distro?.sha256);
	hex("GL renderer", g.virgl?.sha256);
	hex("GL renderer's glue", g.glue?.sha256);
	if (!buildIdOf(m.fingerprint)) throw new NotRestored("manifest", `the manifest's fingerprint names no kernel build id (${JSON.stringify(m.fingerprint)})`);
	return p;
}

/**
 * A snapshot that cannot restore on what this page serves ("mismatch"), else null: a kernel of another build (the SDK
 * matches a snapshot to its kernel by the banner), another image (a snapshot holds the image's SHA-256: the guest's
 * page cache and mounts are of those bytes), another GL renderer (the renderer refuses a blob of another build). The
 * renderer is compared by its files' SHA-256s, stricter than its build id (which only the blob holds).
 */
function buildMismatch(m: Manifest, s: Served): NotRestored | null {
	const id = buildIdOf(m.fingerprint);
	if (id !== s.kernel.buildId) return new NotRestored("mismatch", `the snapshot is of kernel build #${id}, this page serves #${s.kernel.buildId}`);
	if (m.distro.sha256 !== s.distro.sha256)
		return new NotRestored("mismatch", `the snapshot was taken on the image ${short(m.distro.sha256)}, this page serves ${short(s.distro.sha256)}`);
	if (m.gpu.virgl.sha256 !== s.gl.virgl.sha256)
		return new NotRestored("mismatch", `the snapshot was saved with the GL renderer virgl.wasm ${short(m.gpu.virgl.sha256)}, this page serves ${short(s.gl.virgl.sha256)}`);
	if (m.gpu.glue.sha256 !== s.gl.glue.sha256)
		return new NotRestored("mismatch", `the snapshot was saved with the GL renderer's glue virgl.mjs ${short(m.gpu.glue.sha256)}, this page serves ${short(s.gl.glue.sha256)}`);
	return null;
}

/** A refusal if a file's SHA-256 (`got`) is not the manifest's (`want`), else null. */
export function shaMismatch(what: string, url: URL, got: string, want: string): NotRestored | null {
	return got === want ? null : new NotRestored("manifest", `the ${what} (${url.pathname}) has sha256 ${short(got)}, the manifest says ${short(want)}`);
}

/** A refusal if a file's served size (`got`: its HEAD's Content-Length, null without one) is not the one the page knows (`want`), else null. */
export function sizeMismatch(what: string, url: URL, got: number | null, want: number): NotRestored | null {
	return got === null || got === want ? null : new NotRestored("manifest", `the ${what} (${url.pathname}) is ${got} bytes, this page expects ${want}`);
}

/** A snapshot that has a network device (`had`) or not, against this page's network (`net`: ?wisp= gave a Wisp server). */
function deviceMismatch(had: boolean, net: boolean): NotRestored | null {
	if (had && !net) return new NotRestored("mismatch", "the snapshot has a network device: restore it with ?wisp=URL (a Wisp server), not without a network");
	if (!had && net) return new NotRestored("mismatch", "the snapshot has no network device: restore it with ?wisp=0");
	return null;
}

/**
 * Before any download: a refusal ("mismatch") if the manifest's `devices` and this page's network (`net`) differ,
 * since the SDK restores a snapshot only with exactly the devices it had (snapshotDeviceMismatch), else null. A
 * manifest without the list is checked after the download (snapshotMismatch).
 */
export function networkMismatch(m: Manifest, net: boolean): NotRestored | null {
	const devices: unknown = m.devices;
	return Array.isArray(devices) ? deviceMismatch(devices.includes("network"), net) : null;
}

/**
 * After the download: a refusal ("mismatch") if the snapshot is of another kernel than its manifest says, or its
 * network device and this page's network (`net`) differ, else null.
 */
export function snapshotMismatch(m: Manifest, snap: { fingerprint: string; devices: { network?: unknown } }, net: boolean): NotRestored | null {
	if (snap.fingerprint !== m.fingerprint) return new NotRestored("mismatch", `the snapshot is of kernel ${snap.fingerprint}, the manifest says ${m.fingerprint}`);
	return deviceMismatch(snap.devices.network !== undefined, net);
}

/**
 * The sound option of a machine: a boot gets the page's sound card (`out`, null with ?sound=0); a restore gets one
 * exactly when its snapshot has one, since the SDK refuses a device the snapshot did not have, and the reverse
 * (snapshotDeviceMismatch): with ?sound=0 that is `true`, a card whose output is dropped.
 */
export function soundOf<T>(restore: { devices?: object } | undefined, out: T | null): T | boolean {
	if (restore) return (restore.devices as { sound?: unknown } | undefined)?.sound !== undefined ? (out ?? true) : false;
	return out ?? false;
}

/** Android's night mode (`cmd uimode night`) for a visit, and why: the image's dark look for "yes", its light look for "no". */
export interface Night { mode: "yes" | "no"; why: string }

/**
 * The night mode a visit asks Android for: ?dark=1 or ?dark=0 (`param`), else this computer's colour scheme
 * (`prefersDark`: matchMedia's prefers-color-scheme: dark), else null: Android keeps its own (a fresh data disk
 * starts dark).
 */
export function nightOf(param: string | null, prefersDark: boolean | undefined): Night | null {
	if (param === "1" || param === "0") return { mode: param === "1" ? "yes" : "no", why: `?dark=${param}` };
	if (prefersDark === undefined) return null;
	return prefersDark ? { mode: "yes", why: "this computer's dark mode" } : { mode: "no", why: "this computer's light mode" };
}

/** The longest wait for the night mode's command (ms). */
const NIGHT_EXEC_MS = 10000;

/**
 * Android's night mode set to `mode` through the exec path (`cmd uimode night yes|no`, which answers "Night mode:
 * <mode>"): "" once set, else why not. The image's look service follows the mode (wallpaper, colours, icons).
 */
export async function setNight(vm: KernelHandle, mode: Night["mode"], ms = NIGHT_EXEC_MS): Promise<string> {
	let r: ExecResult;
	try {
		r = await execWithin(vm, ms, "cmd", ["uimode", "night", mode]);
	} catch (e) {
		return `Android's night mode was not set: ${(e as Error)?.message ?? e}`;
	}
	if (r.exitCode === 0 && new RegExp(`^Night mode: ${mode}$`, "m").test(r.stdout)) return "";
	return `Android's night mode was not set (${`${r.stdout}${r.stderr}`.trim() || `exit ${r.exitCode}`})`;
}

/** How long the page watches a restored machine's screen once it has been woken (ms). */
export const SCREEN_CHECK_MS = 5000;
/** What the page saw of a restored machine: the renderer's refused commands (vm.gl.stats.gpu.errors), its presents. */
export interface ScreenSample { errors: number | undefined; pictures: number }

/** A machine's screen so far (screenCheck): the renderer's refused commands and presents (not the page's repaints, which a hidden tab does not make). */
export function screenSample(vm: Pick<WorkerKernel, "gl">): ScreenSample {
	const g = vm.gl?.stats.gpu;
	return { errors: g?.errors, pictures: g?.presents ?? 0 };
}

/**
 * Resolves once the page has been visible (`hidden()` false) for `ms` without a break, looked at every `poll` ms: a
 * hidden tab draws nothing, so the screen check waits that time out.
 */
export async function visibleFor(ms: number, hidden: () => boolean, poll = 100): Promise<void> {
	let since = performance.now();
	for (;;) {
		await new Promise((r) => setTimeout(r, poll));
		const now = performance.now();
		if (hidden()) since = now;
		else if (now - since >= ms) return;
	}
}

/** The status line `snapshot` once a restored machine's screen failed its check: the line as it was, then `why`. */
export function screenFailStatus(before: string, why: string): string {
	return `${before}; and its screen failed the check after the resume: ${why}; the link below boots LineageOS fresh`;
}

/**
 * The check after a restore resumes: from the machine's start (`start`) to SCREEN_CHECK_MS after its wake (`end`), the
 * renderer refused none of the guest's commands and a new picture reached the page. A still screen presents nothing,
 * so the wake has SurfaceFlinger composite once (SCANOUT_WAKE). "" if the check passed, else why not.
 */
export function screenCheck(start: ScreenSample, end: ScreenSample): string {
	const why: string[] = [];
	if (end.errors === undefined) why.push("the renderer has no counters");
	else if (end.errors > 0) why.push(`the renderer refused ${end.errors} of Android's GPU commands`);
	if (end.pictures - start.pictures < 1) why.push(`no new picture reached the page within ${SCREEN_CHECK_MS / 1000} s of the scanout wake`);
	return why.join("; ");
}

/**
 * How long the renderer must have run no command and the scanout presented nothing for Android to count as quiet, and
 * the longest wait for it (ms).
 */
const QUIET_IDLE_MS = 500;
const QUIET_WAIT_MS = 5000;
/** The longest wait for the scanout wake's command (ms). */
const WAKE_EXEC_MS = 5000;
/**
 * The scanout wake (wakeAfterSnapshot): SurfaceFlinger composites once (its transaction 1004), so the composer
 * page-flips a frame for the page to draw. A still LineageOS screen presents nothing, so without it a restored one
 * shows no new picture until something on it changes.
 */
export const SCANOUT_WAKE = "service call SurfaceFlinger 1004";
/**
 * After a restore, Android's network renewed (wakeAfterRestore): eth0 down and up, so Android makes a new network and
 * probes it at once. The snapshot is taken with the probe hosts refused (android.ts, androidNet), and LineageOS's
 * browser gets no DNS answer until Android validates: without the renewal a restore waited 254 s for Android's next
 * probe, with it Android validated 2.45 s after the bounce began (2026-12-01). The bounce runs in a subshell that
 * ignores the hangup, and the shell only waits for it: a shell killed at its limit (execWithin: SIGKILL, then the tty
 * server's hangup of its process group) cannot leave eth0 down.
 */
export const NETWORK_RENEW = "(trap '' HUP; ip link set eth0 down; sleep 1; ip link set eth0 up) </dev/null & wait $!";
/** The longest wait for NETWORK_RENEW (ms; it sleeps 1 s). */
const RENEW_EXEC_MS = 10000;

/** vm.exec within `ms`: the program is killed then, and the call gives up even if the guest never answers. */
export async function execWithin(vm: KernelHandle, ms: number, file: string, args: string[]): Promise<ExecResult> {
	const signal = AbortSignal.timeout(ms);
	const run = vm.exec(file, args, { signal });
	run.catch(() => {});
	let timer: ReturnType<typeof setTimeout> | undefined;
	const late = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error("late")), ms + 1000); });
	try {
		return await Promise.race([run, late]);
	} catch (e) {
		if (signal.aborted) throw new Error(`no answer within ${ms / 1000} s`, { cause: e });
		throw e;
	} finally {
		clearTimeout(timer);
	}
}

/** The limits of quietForSnapshot (ms); the tests pass shorter ones. */
export interface QuietLimits { idleMs: number; waitMs: number; wakeMs: number }
const QUIET: QuietLimits = { idleMs: QUIET_IDLE_MS, waitMs: QUIET_WAIT_MS, wakeMs: WAKE_EXEC_MS };

/**
 * Make Android quiet for a snapshot: no guest command, only a wait until the renderer has run no command and the
 * scanout's seq (its presents) has not changed for `idleMs`, within `waitMs`. Every LineageOS save parked this way,
 * at a still screen and in the drawer's motion; a SIGSTOP of SurfaceFlinger and the composer never parks (a stopped
 * task), and turning the display off parked too but took 2.3 s more. Resolves to the undo (wakeAfterSnapshot);
 * rejects, after the undo, if Android did not quieten, with that reason (and the undo's, if it failed too).
 */
export async function quietForSnapshot(vm: KernelHandle, limits: QuietLimits = QUIET): Promise<() => Promise<void>> {
	const undo = () => wakeAfterSnapshot(vm, limits.wakeMs);
	try {
		const gpu = vm.gl?.gpu;
		if (gpu) {
			const t0 = performance.now();
			let n = gpu.stats.commands, seq = gpu.scanout?.seq, since = t0;
			for (;;) {
				await new Promise((res) => setTimeout(res, 50));
				const now = performance.now(), n1 = gpu.stats.commands, seq1 = gpu.scanout?.seq;
				if (n1 !== n || seq1 !== seq) {
					n = n1;
					seq = seq1;
					since = now;
				} else if (now - since >= limits.idleMs) break;
				if (now - t0 > limits.waitMs) throw new Error(`the renderer and the scanout did not go idle for ${limits.idleMs} ms within ${limits.waitMs} ms`);
			}
		}
	} catch (e) {
		const why = (e as Error)?.message ?? String(e);
		const woke = await undo().then(() => "", (u: unknown) => `; and the undo failed: ${(u as Error)?.message ?? u}`);
		throw new Error(`android did not quieten for a snapshot: ${why}${woke}`, { cause: e });
	}
	return undo;
}

/**
 * The undo of quietForSnapshot (after a refused save, or in a page that restored one): the quiet ran no command, so the
 * wake is SCANOUT_WAKE, which makes a still screen present once.
 */
export async function wakeAfterSnapshot(vm: KernelHandle, ms = WAKE_EXEC_MS): Promise<void> {
	let w: ExecResult;
	try {
		w = await execWithin(vm, ms, "sh", ["-c", SCANOUT_WAKE]);
	} catch (e) {
		throw new Error(`the scanout wake did not run: ${(e as Error)?.message ?? e}`, { cause: e });
	}
	if (w.exitCode !== 0) throw new Error(`the scanout wake failed (${`${w.stdout}${w.stderr}`.trim() || `exit ${w.exitCode}`})`);
}

/** The limits of wakeAfterRestore (ms): a wake's and the renewal's, the wake's tries and the pause between them. */
export interface RestoreWakeLimits { wakeMs: number; renewMs: number; tries: number; pauseMs: number }
const RESTORE_WAKE: RestoreWakeLimits = { wakeMs: WAKE_EXEC_MS, renewMs: RENEW_EXEC_MS, tries: 3, pauseMs: 2000 };

/** What wakeAfterRestore did: why the wake failed after its tries, and why the renewal did; "" for each that ran or had nothing to do. */
export interface RestoreWake { wake: string; network: string }

/**
 * A restore's wake (wakeRestored): wakeAfterSnapshot, tried up to `tries` times `pauseMs` apart, then `woke` with why
 * it failed ("" once it ran); then, with a network (`network`: the snapshot's device, which a restore has exactly when
 * the page gives one), NETWORK_RENEW once, whether the wake ran or not: a still screen says nothing of the network.
 * Never rejects: both outcomes are in what it resolves to.
 */
export async function wakeAfterRestore(vm: KernelHandle, network: boolean, woke: (why: string) => void = () => {},
	limits: RestoreWakeLimits = RESTORE_WAKE): Promise<RestoreWake> {
	let wake = "";
	for (let i = 1; ; i++) {
		try {
			await wakeAfterSnapshot(vm, limits.wakeMs);
			wake = "";
			break;
		} catch (e) {
			wake = (e as Error)?.message ?? String(e);
			if (i >= limits.tries) break;
			await new Promise((r) => setTimeout(r, limits.pauseMs));
		}
	}
	woke(wake);
	return { wake, network: network ? await renewNetwork(vm, limits.renewMs) : "" };
}

/** NETWORK_RENEW within `ms`: "" once it ran, else why not. */
async function renewNetwork(vm: KernelHandle, ms: number): Promise<string> {
	let r: ExecResult;
	try {
		r = await execWithin(vm, ms, "sh", ["-c", NETWORK_RENEW]);
	} catch (e) {
		return `Android's network renewal gave no answer: ${(e as Error)?.message ?? e}`;
	}
	return r.exitCode === 0 ? "" : `Android's network was not renewed (${`${r.stdout}${r.stderr}`.trim() || `exit ${r.exitCode}`})`;
}
