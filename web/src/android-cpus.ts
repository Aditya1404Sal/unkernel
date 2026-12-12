// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The android page's CPUs selector (android.html #cpus): it lists the CPU counts this visit may use (a snapshot set's
// or a fresh boot's, as this machine's cores allow: cpusOffered; a plain manifest's own) and marks the one this
// session runs, as soon as they are known: before a fresh boot, and once a restore's manifest is read, before its
// download (again for the fresh boot after a failed restore). A change asks once (cpusConfirmText; the page answers
// later, as a dialog does), then stores the count (localStorage kw.android-cpus; a write the browser refuses, as in a
// private window, changes nothing else) and loads the page's own URL with ?cpus=N (cpusLink: ?restore= and the other
// parameters kept), which restores that count's snapshot of the set, or boots fresh at it; a no, or a question that
// fails, puts the selector back to the count the session runs. While the page is busy (a Save runs, a share sends the
// phone, or an APK install runs: cpusBusy, as for a dropped APK) a change is refused, before the question and again
// after a yes: the status line `cpus refused` says why, and the selector goes back. After a Save ended the session, a
// change is taken: the machine has stopped, and the change reloads at the new count. percpuStatus is the status line `kernel` when the
// kernel's per-CPU allocator fails, which a fresh boot on 8 CPUs can hit. saveBlocker says why a save (or a share's) is
// refused.

import { FINGER_DOWN, SAVE_NOT_HOME, SAVE_RUNNING, SHARE_RUNS, saveLookWaits } from "./wasmdroid-text.ts";

/** What a change asks once; after a Save (`afterSave`) it also says the Save's download links go with the restart. */
export const cpusConfirmText = (n: number, afterSave: boolean) =>
	`Android restarts from its home screen with ${n} CPUs.` +
	(afterSave ? " The download links of the Save on this page go away with the restart: download any file that did not download first." : "");

/** The page's URL `href` with ?cpus=`n` in place of any it had, the rest kept as written (`/` stays readable). */
export function cpusLink(href: string, n: number): string {
	const u = new URL(href);
	const kept = u.search.slice(1).split("&").filter((p) => p && new URLSearchParams(p).keys().next().value !== "cpus");
	u.search = [...kept, `cpus=${n}`].join("&");
	return u.href;
}

/** Why a dropped APK, and a change of CPUs, is refused while a Save runs. */
export const SAVE_RUNS = "a Save runs, and no new input reaches Android while it does; try again if the session goes on";

/**
 * The session's Save: one runs, one ended the session (`saved`: the machine has stopped), or none runs (none was
 * clicked, or one was refused and the session goes on).
 */
export type SaveState = "running" | "saved" | "none";

/**
 * Why the page takes no change of CPUs now, undefined when it does: a Save runs (`save`: SAVE_RUNS), a share sends the
 * phone (`sharing`: SHARE_RUNS; its reload would end the share), or an APK install runs (`installing`: its file,
 * apkInstall's installing()), or a file transfer runs (`transfer`: files-flow's transferring(), either direction). A
 * Save that ended the session holds nothing back.
 */
export function cpusBusy(save: SaveState, installing: string | undefined, sharing = false, transfer?: string): string | undefined {
	if (save === "running") return SAVE_RUNS;
	if (sharing) return SHARE_RUNS;
	if (transfer) return transfer;
	return installing === undefined ? undefined : `an APK install runs (${installing}); try again when it is done`;
}

/**
 * Why a save (Save my phone, Share's, or Advanced's Save snapshot) is refused now, undefined when it may start: one runs
 * (`saving`), a share sends the phone (`sharing`: SHARE_RUNS), a file transfer runs (`transfer`), Android is not at its home screen yet (`home`), an APK
 * install runs (`installing`: cpusBusy's text), the look of Android's night mode is not in place (`lookWaits`:
 * NightMode.saveWaits, "" when it is), or a finger is down on the screen (it would be in the snapshot, and its release
 * would reach the restored Android as a tap).
 */
export function saveBlocker(s: { home: boolean; installing?: string; fingerDown: boolean; saving: boolean; sharing?: boolean; lookWaits?: string; transfer?: string }): string | undefined {
	if (s.saving) return SAVE_RUNNING;
	if (s.sharing) return SHARE_RUNS;
	if (s.transfer) return s.transfer;
	if (!s.home) return SAVE_NOT_HOME;
	const apk = cpusBusy("none", s.installing);
	if (apk) return apk;
	if (s.lookWaits) return saveLookWaits(s.lookWaits);
	return s.fingerDown ? FINGER_DOWN : undefined;
}

export interface CpusSelectOptions {
	select: HTMLSelectElement;
	/** Why no change may start now (cpusBusy's), undefined when one may. */
	busy: () => string | undefined;
	/** Whether a Save ended the session (its download links are on the page). */
	saved: () => boolean;
	/** Asks `text`; resolves to the answer (true: Restart; false: Cancel or Esc). */
	confirm: (text: string) => Promise<boolean>;
	/** Stores the count (localStorage); a throw is ignored. */
	store: (n: number) => void;
	/** The page's URL, and the load of another. */
	href: () => string;
	go: (href: string) => void;
	status: (key: string, value: string | null) => void;
}

/**
 * The selector's fill: the counts this visit may use, smallest first, and the one this session runs (one of them).
 * One option per count; nothing to pick when there is one.
 */
export type CpusFill = (offered: readonly number[], current: number) => void;

/**
 * The selector, wired once; it stays as the page has it (empty and disabled) until the fill it returns is called, as
 * soon as the counts are known and again when they change. A change takes the counts of the last fill.
 */
export function cpusSelect(o: CpusSelectOptions): CpusFill {
	const { select } = o;
	let current = 0;
	/** The selector back to the count the session runs (the last fill's, which may have come while the question was open). */
	const back = () => {
		select.value = String(current);
	};
	const refuse = (n: number, busy: string) => {
		back();
		o.status("cpus refused", `${n} CPUs: refused, ${busy} (at ${(performance.now() / 1000).toFixed(1)} s)`);
	};
	select.addEventListener("change", async () => {
		const n = Number(select.value);
		if (n === current) return;
		const busy = o.busy();
		if (busy) return refuse(n, busy);
		const yes = await o.confirm(cpusConfirmText(n, o.saved())).catch(() => false);
		if (!yes) return back();
		// The page went on while the question was open.
		const now = o.busy();
		if (now) return refuse(n, now);
		try {
			o.store(n);
		} catch {}
		o.go(cpusLink(o.href(), n));
	});
	return (offered, now) => {
		current = now;
		select.replaceChildren(...offered.map((n) => {
			const option = select.ownerDocument.createElement("option");
			option.value = option.textContent = String(n);
			option.selected = n === now;
			return option;
		}));
		select.value = String(now);
		select.disabled = offered.length < 2;
	};
}

/**
 * The status line `kernel` for a console line of the kernel's per-CPU allocator that failed (`percpu: allocation
 * failed`), else null: a fresh boot on 8 CPUs can run out of that memory, and Android then lacks services until a
 * reload.
 */
export function percpuStatus(line: string): string | null {
	return line.includes("percpu: allocation failed") ? "this boot ran out of the kernel's per-CPU memory; reload the page" : null;
}
