// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The files portal's transfers, one at a time in either direction: files from the page into the phone's Download
// folder (take), one listed file or a folder's files as a .zip out to the computer (save, saveAll), the Files tree's
// reads (refresh: the six folders' counts and the room, and the open folder's files; list: a folder opened), and the
// HUD's tap (openDownloads). The guest side is android-files.ts; this module checks before any byte
// (a machine, busy(), a transfer that runs, the phone's room less FILES_MARGIN, the save limit), drives the portal's
// move and the HUD in the page store (android-ui.ts: portal, hud, files*) on MOVE's times, and writes the status lines
// `files`, `files room` and `files index` (landed files Android did not list; android-view.ts toastFor turns them into
// toasts).
//   - In: the portal sucks the first file's card in at once; `send` once suckMs has passed while bytes still go;
//     the ring after ringAfterMs; after the last byte the beam (at the later of the last byte and the suck's end, for
//     beamMs), then the close (closeMs) with the phone's HUD as it starts, once the last file has landed: so the HUD
//     opens at most suckMs + beamMs (1.5 s) after the last byte when the guest lands it in time, and never says
//     COMPLETE before it has. Cancel and failure close at once with no beam. Reduced motion: no suck and no beam; the
//     portal fades (fadeMs) once the files landed and the HUD follows fadeMs later.
//   - Out: the portal reads, flies out (flyMs) once the download started, and closes with the HUD over the stage.
//   - A transfer runs from its start until its portal has closed (transferring(), and the portal `in` or `out`); a save
//     of the phone also waits while Android lists the files that went in (indexing()). Cancel ends files going in, or a
//     Get as .zip between its files (no zip is kept).
//   - Each transfer that starts is a row in the Transfers tab (startTransfer): its bytes, or a zip's files, and its end.
// Every transfer is recorded in `runs` (times on the page clock, performance.now()).
import type { KernelHandle } from "../../js/core/instance.ts";
import { freeBytes, saveRoomAfter } from "./android-apk.ts";
import { Cancelled, FILES_MARGIN, TooBigToRead, indexing, listFolders, listShared, openDownloads, readShared, relParts, sendFile, type SharedFile } from "./android-files.ts";
import { DATA_RAW_MAX } from "./android-manifest.ts";
import type { TransferHandle } from "./android-transfers.ts";
import { androidUi, filesShown, startTransfer, uiFiles, uiHud, uiPortal, type FilesApi, type HudUi, type PortalUi, type Toast } from "./android-ui.ts";
import {
	FILES_EMPTY, FILES_IDLE, FILES_INDEXING, FILES_KEEP, FILES_NOT_READY, FILES_RUN, FILES_SHORT, FILES_UNREAD, FOLDER_REFUSED, filesFailed, filesNoRoom, filesNotListed, hudText,
	saveFailed, saveRoomLost, sendingTile, tooBigText, transferName, zipCut, type FilesTab, type HudFor,
} from "./wasmdroid-text.ts";
import { ZIP_MAX_ENTRIES, storedZip, type ZipInput } from "./zip-write.ts";

/** The move's times (ms); android.css's --files-* variables must match them. */
export const MOVE = { openMs: 600, suckMs: 600, ringAfterMs: 1000, beamMs: 900, closeMs: 400, hudOpenMs: 350, hudMs: 4000, hudEndMs: 450, flyMs: 900, fadeMs: 200 } as const;
/** One Save or Save all is at most this many bytes (the page holds them until the download). */
export const SAVE_MAX = 1024 ** 3;

export interface FilesRun {
	dir: "in" | "out";
	via: "drop" | "target" | "pick" | "save" | "zip";
	/** In: the files' own names; out: the listed paths under the tab's folder. */
	files: string[];
	/** In: the names they landed under in Download; out: the name downloaded. */
	landed: string[];
	/** The bytes moved so far. */
	bytes: number;
	result: "running" | "done" | "cancelled" | "failed" | "refused";
	/** When it was asked for, the first and last byte (out: the download), and when its HUD opened. */
	at: number;
	firstByte?: number;
	lastByte?: number;
	hudAt?: number;
	/** The status line `files` it ended with. */
	message?: string;
	/** A zip a limit cut: the newest n of the folder's `of` files. */
	cut?: { n: number; of: number };
}

/** The guest calls (android-files.ts, android-apk.ts freeBytes); a test gives its own. */
export type FilesGuest = {
	sendFile: typeof sendFile;
	listShared: typeof listShared;
	listFolders: typeof listFolders;
	readShared: typeof readShared;
	openDownloads: typeof openDownloads;
	freeBytes: typeof freeBytes;
	indexing: typeof indexing;
};

export interface FilesOptions {
	/** A status line set (null: removed). */
	status(key: string, value: string | null): void;
	log(m: string): void;
	toast(t: Toast): void;
	/** Why no transfer may start now (a Save of the phone runs, the session ended), else undefined. */
	busy(): string | undefined;
	/** The data disk's changed blocks now, or undefined when not known. */
	dataBlocks(v: KernelHandle): number | undefined;
	/** Starts the download of `blob` as `name`; gives what releases it (the page's Blob URL), which the next Save calls. */
	download(blob: Blob, name: string): (() => void) | void;
	/** The visitor asked for reduced motion. */
	reduced(): boolean;
	guest?: Partial<FilesGuest>;
	/** The clock of `runs` and the status lines (default performance.now; a test gives a mocked one). */
	now?: () => number;
}

/** The HUD's one-line reason for a failed transfer in. */
export function shortReason(e: unknown): string {
	const name = typeof e === "object" && e !== null ? String((e as { name?: unknown }).name ?? "") : "";
	const msg = e instanceof Error ? e.message : typeof e === "string" ? e : String((e as { message?: unknown } | undefined)?.message ?? "");
	if (name === "NotReadableError" || name === "NotFoundError" || msg.includes(FILES_UNREAD)) return FILES_SHORT.read;
	if (msg.includes(FILES_IDLE)) return FILES_SHORT.idle;
	if (/No space left|ENOSPC/.test(msg)) return FILES_SHORT.room;
	return FILES_SHORT.phone;
}

const MiB = (n: number) => (n / 1048576).toFixed(1);
const said = (e: unknown) => (e instanceof Error ? e.message : String(e));
/** A temp name in Download: `.wasmdroid-in.` and 12 random hex digits. */
const tempName = () => `.wasmdroid-in.${Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => b.toString(16).padStart(2, "0")).join("")}`;
const CLOSED: PortalUi = { kind: "closed" };
type InCard = Extract<PortalUi, { kind: "in" }>;
type OutCard = Extract<PortalUi, { kind: "out" }>;
/** A Get as .zip that Cancel stopped after `k` of its `n` files. */
class ZipCancelled extends Error {
	readonly k: number;
	readonly n: number;
	constructor(k: number, n: number) {
		super("cancelled");
		this.k = k;
		this.n = n;
	}
}
/** Files that passed SAVE_MAX as they were read (they grew since the list). */
class TooBig extends Error {
	constructor(bytes: number) {
		super(tooBigText(bytes));
	}
}

export function filesFlow(o: FilesOptions): FilesApi & {
	ready(v: KernelHandle): void;
	never(why: string): void;
	transferring(): string | undefined;
	indexing(): string | undefined;
	runs: FilesRun[];
} {
	const g: FilesGuest = { sendFile, listShared, listFolders, readShared, openDownloads, freeBytes, indexing, ...o.guest };
	const now = o.now ?? (() => performance.now());
	const runs: FilesRun[] = [];
	let vm: KernelHandle | undefined;
	let neverWhy: string | undefined;
	/** The transfer that runs, until its portal has closed; `stop` ends files going in, or a zip between its files. */
	let current: { run: FilesRun; stop?: AbortController } | undefined;
	/** FILES_KEEP was toasted on this visit. */
	let kept = false;
	/** The `files room` line as this flow last left it. */
	let roomLine: string | null = null;
	/** Releases the last Save's download: the page holds one Save's bytes at a time. */
	let lastDownload: (() => void) | void;
	let listSeq = 0;
	let foldersSeq = 0;
	/** A tap's Download opens (taps meanwhile do nothing). */
	let opening = false;
	let hudId = 0;
	let hudTimers: Array<ReturnType<typeof setTimeout>> = [];
	/** Landed files Android did not list, said together: one scan of Download tells several at once. */
	let unlisted: Array<{ name: string; why: string }> = [];

	const secs = (r: FilesRun) => ((now() - r.at) / 1000).toFixed(1);
	const record = (r: FilesRun) => o.log(`[files] ${r.dir} (${r.via}): ${r.result}: ${r.message ?? ""}`);
	/** Why no transfer may start now, else undefined. */
	const refusal = () => (!vm ? neverWhy ?? FILES_NOT_READY : o.busy() ?? (current ? FILES_RUN : undefined));
	const setRoom = (line: string | null) => {
		roomLine = line;
		o.status("files room", line);
	};

	/** A new HUD in place of the one shown: open, show for hudMs, end for hudEndMs, then gone. */
	function showHud(h: HudFor, where: HudUi["where"], r: FilesRun) {
		for (const t of hudTimers) clearTimeout(t);
		hudTimers = [];
		const hud: HudUi = { ...hudText(h), where, step: "open", id: ++hudId };
		r.hudAt = now();
		uiHud(hud);
		const step = (ms: number, next: HudUi | null) => hudTimers.push(setTimeout(() => {
			if (androidUi.get().hud?.id === hud.id) uiHud(next);
		}, ms));
		step(MOVE.hudOpenMs, { ...hud, step: "show" });
		step(MOVE.hudOpenMs + MOVE.hudMs, { ...hud, step: "end" });
		step(MOVE.hudOpenMs + MOVE.hudMs + MOVE.hudEndMs, null);
	}
	/** The HUD `id` goes now (its end step, then gone), if it still shows. */
	function hudGoes(id: number) {
		const h = androidUi.get().hud;
		if (!h || h.id !== id || h.step === "end") return;
		for (const t of hudTimers) clearTimeout(t);
		uiHud({ ...h, step: "end" });
		hudTimers = [setTimeout(() => {
			if (androidUi.get().hud?.id === id) uiHud(null);
		}, MOVE.hudEndMs)];
	}

	/**
	 * The portal's move for transfer `r`, from `card`: its fields changed with `set`, its timers with `after`. `close`
	 * clears them, shows the HUD as the close starts (reduced motion: fadeMs later) and ends the transfer once closed.
	 */
	function move<C extends InCard | OutCard>(r: FilesRun, card: C, reduced: boolean) {
		const timers = new Set<ReturnType<typeof setTimeout>>();
		let p: C = card, closing = false;
		uiPortal(p);
		const after = (ms: number, f: () => void) => {
			const t = setTimeout(() => {
				timers.delete(t);
				f();
			}, ms);
			timers.add(t);
		};
		return {
			after,
			set(part: Partial<C>) {
				if (closing) return;
				p = { ...p, ...part };
				uiPortal(p);
			},
			close(h: HudFor, where: HudUi["where"]) {
				if (closing) return;
				for (const t of timers) clearTimeout(t);
				timers.clear();
				p = { ...p, step: "close" };
				uiPortal(p);
				closing = true;
				if (reduced) after(MOVE.fadeMs, () => showHud(h, where, r));
				else showHud(h, where, r);
				after(reduced ? MOVE.fadeMs : MOVE.closeMs, () => {
					uiPortal(CLOSED);
					if (androidUi.get().filesTile !== null) uiFiles({ filesTile: null });
					if (current?.run === r) current = undefined;
				});
			},
		};
	}

	/** A landed file's INDEX failed twice: logged, and named in the status line `files index` (its toast stays). */
	const notListed = (why: string, path: string) => {
		if (!unlisted.length) queueMicrotask(() => {
			const told = unlisted;
			unlisted = [];
			for (const w of new Set(told.map((x) => x.why))) o.log(`[files] ${w}`);
			o.status("files index", filesNotListed(told.map((x) => x.name)));
		});
		unlisted.push({ name: path.slice(path.lastIndexOf("/") + 1), why });
	};

	/** Reads the open Files panel again after files landed or a Save failed, keeping what it shows until the answers. */
	const reread = () => {
		if (filesShown(androidUi.get())) refresh();
	};

	async function sendIn(files: readonly File[], r: FilesRun) {
		const v = vm!, n = files.length, total = files.reduce((t, f) => t + f.size, 0), reduced = o.reduced();
		const stop = new AbortController();
		current = { run: r, stop };
		const m = move<InCard>(r, { kind: "in", step: reduced ? "send" : "suck", name: files[0]!.name, size: files[0]!.size, i: 1, n, got: 0, ring: false }, reduced);
		const row = startTransfer({ dir: "in", name: transferName(files.map((f) => f.name)), total });
		uiFiles({ filesTile: sendingTile(0, total) });
		// The beam waits for the later of the last byte and the suck's end; the close for the beam's end and the landing.
		let lastByte = false, suckOver = reduced, beamOver = reduced, landed = false;
		const finish = () => {
			if (landed && beamOver) m.close({ kind: "in", names: r.landed }, "phone");
		};
		const beam = () => {
			if (reduced) return;
			m.set({ step: "beam" });
			m.after(MOVE.beamMs, () => {
				beamOver = true;
				finish();
			});
		};
		const gotLast = () => {
			if (lastByte) return;
			lastByte = true;
			r.lastByte = now();
			if (suckOver) beam();
		};
		if (!reduced) m.after(MOVE.suckMs, () => {
			suckOver = true;
			if (lastByte) beam();
			else m.set({ step: "send" });
		});
		m.after(MOVE.ringAfterMs, () => {
			if (!lastByte) m.set({ ring: true });
		});
		let setLine = false, lineBefore: string | null = null;
		try {
			const free = await g.freeBytes(v);
			if (stop.signal.aborted) throw new Cancelled("cancelled");
			const room = Math.max(0, free - FILES_MARGIN);
			if (total > room) {
				r.result = "refused";
				r.message = `refused: ${filesNoRoom(room, total)}`;
				o.status("files", r.message);
				row.end("failed");
				m.close({ kind: "failed", short: FILES_SHORT.room }, "phone");
				return;
			}
			// The files go in either way; the visitor is told when the phone can no longer be saved.
			const blocks = o.dataBlocks(v);
			const after = blocks === undefined ? 0 : saveRoomAfter(blocks, total);
			if (after > DATA_RAW_MAX) {
				lineBefore = roomLine;
				setLine = true;
				setRoom(saveRoomLost(after, DATA_RAW_MAX, false, n === 1 ? "this file" : "these files"));
			}
			let done = 0, shown = -Infinity;
			for (const [k, file] of files.entries()) {
				const i = k + 1;
				if (i > 1) m.set({ name: file.name, size: file.size, i, got: 0 });
				let pct = -1;
				const say = (got: number, force = false) => {
					if (!force && now() - shown < 250) return;
					shown = now();
					o.status("files", `sending ${i} of ${n}: ${file.name}, ${MiB(got)} of ${MiB(file.size)} MiB (${secs(r)} s)`);
				};
				say(0, i === 1);
				const name = await g.sendFile(v, file, {
					temp: tempName(),
					signal: stop.signal,
					onBytes: (got) => {
						if (got > 0) r.firstByte ??= now();
						r.bytes = done + got;
						row.progress(r.bytes);
						const p = file.size > 0 ? Math.floor((got * 100) / file.size) : 100;
						if (p !== pct) {
							pct = p;
							m.set({ got });
						}
						const tile = sendingTile(done + got, total);
						if (androidUi.get().filesTile !== tile) uiFiles({ filesTile: tile });
						say(got);
						if (i === n && got >= file.size) gotLast();
					},
					onIndexed: (why, path) => {
						if (why) notListed(why, path);
					},
				});
				done += file.size;
				r.bytes = done;
				r.landed.push(name);
			}
			gotLast();
			r.result = "done";
			r.message = `sent ${n === 1 ? "1 file" : `${n} files`}, ${MiB(total)} MiB in ${secs(r)} s: ${r.landed.join(", ")}`;
			o.status("files", r.message);
			row.end("done");
			landed = true;
			finish();
		} catch (e) {
			const k = r.landed.length;
			if (e instanceof Cancelled || stop.signal.aborted) {
				r.result = "cancelled";
				r.message = `cancelled after ${k} of ${n} files (${secs(r)} s)`;
				o.status("files", r.message);
				row.end("cancelled");
				m.close({ kind: "cancelled", k, n }, "phone");
			} else {
				r.result = "failed";
				r.message = `failed: ${filesFailed(said(e), k, n)}`;
				o.status("files", r.message);
				row.end("failed");
				m.close({ kind: "failed", short: shortReason(e) }, "phone");
			}
		} finally {
			// The line says what the files do to the save; files that wrote no byte leave it as it was.
			if (setLine && r.firstByte === undefined) setRoom(lineBefore);
			if (r.landed.length) {
				// A save-limit line this transfer set is the news: FILES_KEEP's toast would replace its toast.
				if (!kept && !(setLine && r.firstByte !== undefined) && (r.result === "done" || r.result === "cancelled")) {
					kept = true;
					o.toast({ msg: FILES_KEEP, stay: true });
				}
				reread();
			}
			record(r);
		}
	}

	function take(files: readonly File[], folders: number, via: "drop" | "target" | "pick") {
		const r: FilesRun = { dir: "in", via, files: files.map((f) => f.name), landed: [], bytes: 0, result: "running", at: now() };
		if (folders) {
			o.status("files", `refused: ${FOLDER_REFUSED}`);
			o.log(`[files] ${folders} folder${folders === 1 ? "" : "s"} refused`);
		}
		if (!files.length) {
			if (!folders) return;
			r.result = "refused";
			r.message = `refused: ${FOLDER_REFUSED}`;
			runs.push(r);
			return;
		}
		runs.push(r);
		const why = refusal();
		if (why) {
			r.result = "refused";
			r.message = `refused: ${why}`;
			o.status("files", r.message);
			return record(r);
		}
		void sendIn(files, r);
	}

	/**
	 * A Save's read (`read`), its download as `name`, its move and its row; `stop` (a zip's) ends the read between files:
	 * `read` throws ZipCancelled then, and nothing is downloaded.
	 */
	async function sendOut(r: FilesRun, name: string, row: TransferHandle, read: () => Promise<{ blob: Blob; cut?: FilesRun["cut"] }>, stop?: AbortController) {
		const reduced = o.reduced();
		current = { run: r, stop };
		lastDownload?.();
		lastDownload = undefined;
		const m = move<OutCard>(r, { kind: "out", step: "read", name }, reduced);
		try {
			const { blob, cut } = await read();
			if (blob.size > SAVE_MAX) throw new TooBig(blob.size);
			lastDownload = o.download(blob, name);
			r.lastByte = now();
			r.bytes = blob.size;
			r.landed = [name];
			r.result = "done";
			if (cut) r.cut = cut;
			r.message = `saved ${name}, ${MiB(blob.size)} MiB (${secs(r)} s)${cut ? `: ${zipCut(cut.n, cut.of)}` : ""}`;
			o.status("files", r.message);
			row.end("done", cut?.of);
			uiFiles({ filesSaving: null, filesZip: null });
			const hud: HudFor = { kind: "out", name, ...(cut ? { cut } : {}) };
			if (reduced) m.close(hud, "stage");
			else {
				m.set({ step: "fly" });
				m.after(MOVE.flyMs, () => m.close(hud, "stage"));
			}
		} catch (e) {
			uiFiles({ filesSaving: null, filesZip: null });
			if (e instanceof ZipCancelled) {
				r.result = "cancelled";
				r.message = `cancelled ${name} after ${e.k} of ${e.n} files (${secs(r)} s)`;
				o.status("files", r.message);
				row.end("cancelled");
				m.close({ kind: "zip-cancelled" }, "stage");
				return;
			}
			r.result = "failed";
			r.message = `not saved: ${e instanceof TooBig ? e.message : saveFailed(name, said(e))}`;
			o.status("files", r.message);
			row.end("failed");
			m.close({ kind: "failed", short: FILES_SHORT.out }, "stage");
			// The list may name a file that went or changed: the next press sees it as it is.
			reread();
		} finally {
			record(r);
		}
	}

	/** A Save refused before any read: why, as `not saved:`. */
	function notSaved(r: FilesRun, why: string) {
		r.result = "refused";
		r.message = `not saved: ${why}`;
		o.status("files", r.message);
		record(r);
	}

	function save(f: SharedFile) {
		const name = relParts(f.rel).name;
		const r: FilesRun = { dir: "out", via: "save", files: [f.rel], landed: [], bytes: 0, result: "running", at: now() };
		runs.push(r);
		const why = refusal() ?? (f.size > SAVE_MAX ? tooBigText(f.size) : undefined);
		if (why) return notSaved(r, why);
		const v = vm!;
		uiFiles({ filesSaving: f.path });
		const row = startTransfer({ dir: "out", name, total: f.size });
		void sendOut(r, name, row, () => g.readShared(v, f, { max: SAVE_MAX, onBytes: (got) => row.progress(got) }).then((blob) => ({ blob }), (e: unknown) => {
			throw e instanceof TooBigToRead ? new TooBig(e.bytes) : e;
		}));
	}

	function saveAll(tab: FilesTab) {
		const s = androidUi.get(), l = s.filesList;
		// The open folder's shown list if it is all of it, else the folder is listed (up to the zip's limit) as the
		// read's first step.
		const shown = l?.state === "ok" && l.tab === tab && s.filesTab === tab && l.files.length && !l.more ? l.files : null;
		const name = `phone-${tab}.zip`;
		const r: FilesRun = { dir: "out", via: "zip", files: shown?.map((f) => f.rel) ?? [], landed: [], bytes: 0, result: "running", at: now() };
		runs.push(r);
		const sum = (fs: readonly SharedFile[]) => fs.reduce((t, f) => t + f.size, 0);
		const why = refusal() ?? (shown && sum(shown) > SAVE_MAX ? tooBigText(sum(shown)) : undefined);
		if (why) return notSaved(r, why);
		const v = vm!;
		uiFiles({ filesZip: tab });
		// One row that counts the files read; Cancel stops it before the next file's read.
		const row = startTransfer({ dir: "out", name, total: shown?.length ?? 0, unit: "files" });
		const stop = new AbortController();
		const stopped = (k: number, n: number) => {
			if (stop.signal.aborted) throw new ZipCancelled(k, n);
		};
		void sendOut(r, name, row, async () => {
			const listed = shown ? { files: shown, more: 0 } : await g.listShared(v, tab, ZIP_MAX_ENTRIES);
			const files = listed.files;
			stopped(0, files.length);
			if (!shown) {
				r.files = files.map((f) => f.rel);
				if (!files.length) throw new Error(FILES_EMPTY);
				if (sum(files) > SAVE_MAX) throw new TooBig(sum(files));
				row.progress(0, files.length);
			}
			const entries: ZipInput[] = [];
			let got = 0;
			for (const f of files) {
				stopped(entries.length, files.length);
				uiFiles({ filesSaving: f.path });
				let blob: Blob;
				try {
					blob = await g.readShared(v, f, { max: SAVE_MAX - got });
				} catch (e) {
					throw e instanceof TooBigToRead ? new TooBig(got + e.bytes) : new Error(`${f.rel}: ${said(e)}`);
				}
				// The sizes are the ones read: a file may have changed since the list.
				got += blob.size;
				if (got > SAVE_MAX) throw new TooBig(got);
				entries.push({ name: f.rel, blob, mtime: new Date(f.mtime * 1000) });
				row.progress(entries.length);
			}
			stopped(entries.length, files.length);
			const blob = await storedZip(entries);
			// A Cancel while the zip was built (its CRCs read every file again) keeps no zip either.
			stopped(entries.length, files.length);
			return listed.more ? { blob, cut: { n: files.length, of: files.length + listed.more } } : { blob };
		}, stop);
	}

	/**
	 * Opens `tab` and reads its list (quiet: a shown list of `tab` stays until the answer); only the newest request, still
	 * on its folder, is kept.
	 */
	async function read(tab: FilesTab, quiet: boolean) {
		const seq = ++listSeq;
		const l = androidUi.get().filesList;
		const loud = !quiet || l?.tab !== tab || l.state !== "ok";
		if (loud) uiFiles({ filesTab: tab, filesList: { tab, state: "reading" } });
		const keep = () => seq === listSeq && androidUi.get().filesTab === tab;
		const v = vm;
		// No machine, a save of the phone that runs (no new input then) or an ended session: no guest call; a quiet read
		// keeps the shown list.
		const why = !v ? neverWhy ?? FILES_NOT_READY : o.busy();
		if (!v || why) {
			if (loud && keep()) uiFiles({ filesList: { tab, state: "error", why: why! } });
			return;
		}
		const x = await g.listShared(v, tab).then((value) => ({ value }), (e: unknown) => ({ why: said(e) }));
		if (!keep()) return;
		if ("why" in x) return uiFiles({ filesList: { tab, state: "error", why: x.why } });
		if (x.value.skipped) o.log(`[files] list ${tab}: ${x.value.skipped}`);
		uiFiles({ filesList: { tab, state: "ok", files: x.value.files, more: x.value.more, guestNow: x.value.guestNow, at: Date.now() } });
	}

	/** Reads the six folders' counts and the room (a shown tree stays until the answer); only the newest answer is kept. */
	async function readFolders() {
		const seq = ++foldersSeq;
		const shown = androidUi.get().filesFolders?.state === "ok";
		const v = vm, why = !v ? neverWhy ?? FILES_NOT_READY : o.busy();
		if (!v || why) {
			if (!shown) uiFiles({ filesFolders: { state: "error", why: why! } });
			return;
		}
		if (!shown) uiFiles({ filesFolders: { state: "reading" } });
		const [l, free] = await Promise.allSettled([g.listFolders(v), g.freeBytes(v)]);
		if (seq !== foldersSeq) return;
		if (l.status === "rejected") return uiFiles({ filesFolders: { state: "error", why: said(l.reason) } });
		const room = free.status === "fulfilled" ? Math.max(0, free.value - FILES_MARGIN) : null;
		uiFiles({ filesFolders: { state: "ok", folders: l.value, room } });
	}

	/** The Files panel opened, or Refresh: the six folders and the open folder's files, each with one guest command. */
	function refresh() {
		void readFolders();
		const tab = androidUi.get().filesTab;
		if (tab) void read(tab, true);
	}

	return {
		runs,
		take,
		/** Ends the files going in (the ones landed stay), or a Get as .zip before its next file (no zip is kept). */
		cancel() {
			if (current?.stop && current.run.result === "running") current.stop.abort();
		},
		list: (tab) => void read(tab, false),
		refresh,
		save,
		saveAll,
		openDownloads() {
			const v = vm, id = androidUi.get().hud?.id;
			if (!v || opening) return;
			const why = o.busy();
			if (why) return o.status("files", `refused: ${why}`);
			opening = true;
			void g.openDownloads(v).catch((e: unknown) => o.log(`[files] Download did not open: ${said(e)}`)).then(() => {
				opening = false;
				if (id !== undefined) hudGoes(id);
			});
		},
		/** The machine to send into and read from, once it serves exec. */
		ready(v: KernelHandle) {
			vm = v;
		},
		/** No machine will come on this visit: why, for a transfer asked for anyway. */
		never(why: string) {
			neverWhy = why;
		},
		/** FILES_RUN while a transfer runs (either direction, until its portal has closed), else undefined. */
		transferring: () => (current ? FILES_RUN : undefined),
		/** FILES_INDEXING while Android lists landed files (its INDEX queue is not empty), else undefined: a save waits. */
		indexing: () => (vm && g.indexing(vm) ? FILES_INDEXING : undefined),
	};
}
