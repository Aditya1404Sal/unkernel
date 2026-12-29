// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The Transfers tab's rows (BottomPanel.tsx): each file transfer and APK install of this tab's life, newest first, at
// most TRANSFERS_MAX, in memory only. A row's handle (transferRow) puts it in the list and updates it in place.
import { MB, fileSizeText } from "./wasmdroid-text.ts";

export type TransferState = "running" | "done" | "failed" | "cancelled";
/**
 * One row: into the phone (in) or to the computer (out), its name (a file's, an app's, a zip's or "N files"), what is
 * done of its total in bytes, or in files with `unit` (a zip counts the files it read), and its state. `of`: a zip the
 * entry limit cut, its folder's count of files.
 */
export type Transfer = { id: number; dir: "in" | "out"; name: string; done: number; total: number; state: TransferState; unit?: "files"; of?: number };
/** The rows kept. */
export const TRANSFERS_MAX = 50;

/** Both sizes of a row's line, by its total: whole MB from 10 MB, else the file sizes' words. */
const sizes = (done: number, total: number) => (total >= 10e6 ? `${MB(done)} MB of ${MB(total)} MB` : `${fileSizeText(done)} of ${fileSizeText(total)}`);

/** A count of files with its thousands marked: 65,534. */
const count = (n: number) => String(n).replace(/\B(?=(\d{3})+$)/g, ",");
/** A row's line: "18 MB of 300 MB" or "120 of 600 files" while it runs; a cut zip's "65,534 of 70,000 files"; else its end. */
export function transferLine(t: Transfer): string {
	if (t.state === "done" && t.of !== undefined) return `${count(t.done)} of ${count(t.of)} files`;
	if (t.state !== "running") return t.state;
	if (t.unit !== "files") return sizes(t.done, t.total);
	return t.total ? `${count(t.done)} of ${count(t.total)} ${t.total === 1 ? "file" : "files"}` : "listing files";
}
/** How far its fill line goes, 0 to 100. */
export const transferPct = (t: Transfer) => (t.state === "done" ? 100 : t.total > 0 ? Math.min(100, (t.done * 100) / t.total) : 0);
/** The rows that run (the tab's count). */
export const transfersRunning = (list: readonly Transfer[]) => list.filter((t) => t.state === "running").length;
/** The list with a new row `t` first (`added`, the newest TRANSFERS_MAX kept), or `t` in its row's place; a row no longer kept stays out. */
export function withTransfer(list: readonly Transfer[], t: Transfer, added: boolean): readonly Transfer[] {
	if (added) return [t, ...list].slice(0, TRANSFERS_MAX);
	const at = list.findIndex((x) => x.id === t.id);
	return at < 0 ? list : list.map((x, i) => (i === at ? t : x));
}

/** What a transfer tells its row as it goes. */
export interface TransferHandle {
	/** What is done (bytes, or files), and the total once it is known. */
	progress(done: number, total?: number): void;
	/** Its end; a done one is whole. `of`: a zip the entry limit cut, its folder's count of files. Later calls do nothing. */
	end(state: Exclude<TransferState, "running">, of?: number): void;
}
export type TransferStart = { dir: Transfer["dir"]; name: string; total: number; unit?: "files" };

let lastId = 0;
/** A running row put with `put` now (added); its progress is put when its whole percent (or count of files) changes. */
export function transferRow(put: (t: Transfer, added: boolean) => void, o: TransferStart): TransferHandle {
	let t: Transfer = { id: ++lastId, dir: o.dir, name: o.name, done: 0, total: o.total, state: "running", ...(o.unit ? { unit: o.unit } : {}) };
	put(t, true);
	const step = (x: Transfer) => (x.unit === "files" ? x.done : Math.floor(transferPct(x)));
	return {
		progress(done, total = t.total) {
			if (t.state !== "running") return;
			const next = { ...t, done, total };
			const changed = total !== t.total || step(next) !== step(t);
			t = next;
			if (changed) put(t, false);
		},
		end(state, of) {
			if (t.state !== "running") return;
			t = { ...t, state, ...(state === "done" ? { done: t.total } : {}), ...(of === undefined ? {} : { of }) };
			put(t, false);
		},
	};
}
