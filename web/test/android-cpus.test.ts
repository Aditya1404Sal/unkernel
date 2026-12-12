// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// Unit tests for the android page's CPU selector (src/android-cpus.ts) without a DOM: the counts it lists, the link a
// change loads (cpusLink: ?cpus=N, with ?restore= and the other parameters kept), the question (answered later: Restart
// or Cancel), the stored choice (a write the browser refuses changes nothing), and a change refused while the page is
// busy (cpusBusy: a Save runs, or an APK install runs, as apkInstall reports it) and taken after a Save ended the
// session, against fake page elements; the toasts the page shows for the lines written (android-view.ts toastFor); and
// a visit's counts per Android version (android-manifest.ts visitCpus), which pick its set or a fresh boot.
//
//   node --test web/test/android-cpus.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import type { KernelHandle } from "../../js/core/instance.ts";
import { apkInstall } from "../src/android-apk.ts";
import { cpusBusy, cpusConfirmText, cpusLink, cpusSelect, percpuStatus, saveBlocker } from "../src/android-cpus.ts";
import { CPU_COUNTS, cpusChosen, cpusOffered, visitCpus, type CpuWish } from "../src/android-manifest.ts";
import { toastFor } from "../src/android-view.ts";
import { FILES_RUN, SHARE_RUNS } from "../src/wasmdroid-text.ts";
import { defaultRestore } from "../src/wasmdroid-visit.ts";

const PAGE = "http://127.0.0.1:8491/android.html?restore=/lineage/set.json&wisp=ws://127.0.0.1:8492/&cpus=4#log";
/** The line a dropped APK gets while a Save runs (SAVE_RUNS), which a change of CPUs gets too. */
const SAVE_RUNS = "a Save runs, and no new input reaches Android while it does; try again if the session goes on";

type FakeOption = { value: string; textContent: string; selected: boolean };

/** Until the promises settled so far have run their continuations. */
const settled = () => new Promise((r) => setImmediate(r));

/**
 * cpusSelect on a fake <select> at `PAGE`, filled with `offered` and `current` (null: not yet): `fill` fills it again,
 * `pick(v)` is the visitor's change, settled once the question is answered (`answer`: yes, or the answer's promise);
 * what it asked, stored, loaded and said, and how many change listeners it has.
 */
function selector(offered: number[] | null, current: number, o: { busy?: () => string | undefined; yes?: boolean; answer?: () => Promise<boolean>; saved?: boolean; store?: (n: number) => void } = {}) {
	let change: (() => void) | undefined, listeners = 0;
	const select = {
		value: "", disabled: true, options: [] as FakeOption[],
		ownerDocument: { createElement: (): FakeOption => ({ value: "", textContent: "", selected: false }) },
		replaceChildren(...c: FakeOption[]) {
			select.options = c;
		},
		addEventListener(type: string, f: () => void) {
			if (type !== "change") return;
			change = f;
			listeners++;
		},
	};
	const asked: string[] = [], stored: number[] = [], loaded: string[] = [], statuses: Array<[string, string | null]> = [];
	const fill = cpusSelect({
		select: select as unknown as HTMLSelectElement, busy: o.busy ?? (() => undefined), saved: () => o.saved ?? false,
		confirm: async (text) => {
			asked.push(text);
			return o.answer ? o.answer() : o.yes ?? true;
		},
		store: o.store ?? ((n) => void stored.push(n)), href: () => PAGE, go: (href) => void loaded.push(href), status: (k, v) => void statuses.push([k, v]),
	});
	if (offered) fill(offered, current);
	const pick = async (v: string) => {
		select.value = v;
		change!();
		await settled();
	};
	return { select, fill, pick, asked, stored, loaded, statuses, listeners: () => listeners };
}

test("cpusLink: the page's own URL with ?cpus=N; ?restore=, the other parameters and the hash kept", () => {
	const u = new URL(cpusLink(PAGE, 8));
	assert.equal(u.origin + u.pathname, "http://127.0.0.1:8491/android.html");
	assert.deepEqual([...u.searchParams], [["restore", "/lineage/set.json"], ["wisp", "ws://127.0.0.1:8492/"], ["cpus", "8"]]);
	assert.equal(u.hash, "#log");
	assert.equal(cpusLink(PAGE, 8), "http://127.0.0.1:8491/android.html?restore=/lineage/set.json&wisp=ws://127.0.0.1:8492/&cpus=8#log", "the rest as it was written");
	assert.equal(cpusLink("http://127.0.0.1:8491/android.html", 4), "http://127.0.0.1:8491/android.html?cpus=4", "a fresh boot's link: no ?restore=");
	assert.deepEqual([...new URL(cpusLink("http://127.0.0.1:8491/android.html?cpus=16&cpus=2", 8)).searchParams], [["cpus", "8"]], "one ?cpus=, the new one");
});

test("cpusSelect lists the offered counts and marks the one this session runs; with one count there is nothing to pick", () => {
	const s = selector([4, 8], 8);
	assert.deepEqual(s.select.options.map((o) => [o.value, o.textContent, o.selected]), [["4", "4", false], ["8", "8", true]]);
	assert.equal(s.select.value, "8");
	assert.equal(s.select.disabled, false);
	const one = selector([4], 4);
	assert.deepEqual(one.select.options.map((o) => o.value), ["4"]);
	assert.equal(one.select.disabled, true, "a machine of fewer than 8 cores, a set without 8, or a plain manifest");
});

test("cpusSelect is wired once and filled when the counts are known: empty and disabled before, filled again after a failed restore", async () => {
	const s = selector(null, 0);
	assert.deepEqual([s.select.options, s.select.disabled, s.listeners()], [[], true, 1], "the restore's manifest is not read yet");
	// A version 1 set: 4 only, nothing to pick while its snapshot downloads.
	s.fill([4], 4);
	assert.deepEqual([s.select.options.map((o) => o.value), s.select.disabled], [["4"], true]);
	// The restore failed: the fresh boot's counts, on a machine of 18 cores.
	s.fill([4, 8], 4);
	assert.deepEqual([s.select.options.map((o) => [o.value, o.selected]), s.select.value, s.select.disabled], [[["4", true], ["8", false]], "4", false]);
	assert.equal(s.listeners(), 1, "a fill adds no listener");
	await s.pick("8");
	assert.deepEqual(s.asked, ["Android restarts from its home screen with 8 CPUs."], "asked once");
	assert.equal(new URL(s.loaded[0]!).searchParams.get("cpus"), "8");
	// The count shown last is the one it runs: picking it asks nothing.
	const again = selector([4, 8], 8);
	again.fill([4, 8], 4);
	await again.pick("4");
	assert.deepEqual([again.asked, again.loaded], [[], []]);
});

test("a change asks once, then stores the count and loads the page with ?cpus=N, ?restore= kept; a no changes nothing", async () => {
	const s = selector([4, 8], 4);
	await s.pick("8");
	assert.deepEqual(s.asked, ["Android restarts from its home screen with 8 CPUs."]);
	assert.equal(cpusConfirmText(8, false), s.asked[0]);
	assert.deepEqual(s.stored, [8]);
	assert.equal(s.loaded.length, 1);
	const u = new URL(s.loaded[0]!);
	assert.equal(u.searchParams.get("cpus"), "8");
	assert.equal(u.searchParams.get("restore"), "/lineage/set.json", "the same set, restored at 8 (a fresh boot's link boots fresh at 8)");
	assert.deepEqual(s.statuses, []);
	const no = selector([4, 8], 8, { yes: false });
	await no.pick("4");
	assert.deepEqual(no.asked, ["Android restarts from its home screen with 4 CPUs."]);
	assert.deepEqual([no.stored, no.loaded, no.statuses], [[], [], []]);
	assert.equal(no.select.value, "8", "back to the count it runs");
	// The count it runs already: nothing is asked.
	const same = selector([4, 8], 4);
	await same.pick("4");
	assert.deepEqual([same.asked, same.stored, same.loaded], [[], [], []]);
});

test("the question is answered later: nothing happens while it is open; Cancel (or Esc) puts the count back and neither stores nor loads", async () => {
	let answer: (yes: boolean) => void = () => {};
	const s = selector([4, 8], 4, { answer: () => new Promise((r) => { answer = r; }) });
	await s.pick("8");
	assert.deepEqual(s.asked, [cpusConfirmText(8, false)]);
	assert.deepEqual([s.select.value, s.stored, s.loaded, s.statuses], ["8", [], [], []], "the question is open: the pick shows, nothing else");
	answer(false);
	await settled();
	assert.deepEqual([s.select.value, s.stored, s.loaded, s.statuses], ["4", [], [], []], "the count it runs, no line");
	// A fill while the question was open (a restore failed and the fresh boot's counts came): Cancel goes back to it.
	await s.pick("8");
	s.fill([4, 8], 8);
	s.select.value = "4";
	answer(false);
	await settled();
	assert.deepEqual([s.select.value, s.stored, s.loaded], ["8", [], []]);
});

test("a Save or an APK install that started while the question was open refuses the change after Restart", async () => {
	let answer: (yes: boolean) => void = () => {}, saving = false;
	const s = selector([4, 8], 4, { busy: () => cpusBusy(saving ? "running" : "none", undefined), answer: () => new Promise((r) => { answer = r; }) });
	await s.pick("8");
	saving = true;
	answer(true);
	await settled();
	assert.deepEqual([s.select.value, s.stored, s.loaded], ["4", [], []]);
	assert.equal(s.statuses[0]![0], "cpus refused");
	assert.match(s.statuses[0]![1]!, /^8 CPUs: refused, a Save runs, /);
});

test("a question that fails (its dialog went away) is a Cancel", async () => {
	const s = selector([4, 8], 4, { answer: () => Promise.reject(new Error("the dialog was removed")) });
	await s.pick("8");
	assert.deepEqual([s.select.value, s.stored, s.loaded, s.statuses], ["4", [], [], []]);
});

test("a write the browser refuses (a private window) still loads the link, with no error line", async () => {
	const s = selector([4, 8], 4, {
		store: () => {
			throw new DOMException("The operation is insecure.", "SecurityError");
		},
	});
	await s.pick("8");
	assert.equal(new URL(s.loaded[0]!).searchParams.get("cpus"), "8");
	assert.deepEqual(s.statuses, []);
});

test("a change while a Save runs is refused with the busy message and the selector goes back; nothing is asked, stored or loaded", async () => {
	let saving = true;
	const s = selector([4, 8], 4, { busy: () => cpusBusy(saving ? "running" : "none", undefined) });
	await s.pick("8");
	assert.deepEqual([s.asked, s.stored, s.loaded], [[], [], []], "no reload: the Save goes on");
	assert.equal(s.select.value, "4");
	assert.equal(s.statuses.length, 1);
	assert.equal(s.statuses[0]![0], "cpus refused");
	assert.match(s.statuses[0]![1]!, /^8 CPUs: refused, a Save runs, and no new input reaches Android while it does; try again if the session goes on \(at \d+\.\d s\)$/);
	assert.deepEqual(toastFor(...s.statuses[0]!), { msg: "8 CPUs: refused, a Save runs, and no new input reaches Android while it does; try again if the session goes on" }, "the toast");
	// The Save was refused and the session goes on: a change now asks.
	saving = false;
	await s.pick("8");
	assert.deepEqual(s.asked, ["Android restarts from its home screen with 8 CPUs."]);
	assert.equal(s.loaded.length, 1);
});

test("cpusBusy: refused while a Save runs or an APK install runs; taken when no Save runs and after a Save ended the session", () => {
	assert.equal(cpusBusy("running", undefined), SAVE_RUNS);
	assert.equal(cpusBusy("running", "Etar.apk"), SAVE_RUNS, "a Save is named first");
	assert.equal(cpusBusy("none", "Etar.apk"), "an APK install runs (Etar.apk); try again when it is done");
	assert.equal(cpusBusy("none", undefined), undefined, "no Save clicked, or one refused: the session goes on");
	assert.equal(cpusBusy("saved", undefined), undefined, "the machine has stopped: the change reloads at the new count");
	assert.equal(cpusBusy("saved", "Etar.apk"), "an APK install runs (Etar.apk); try again when it is done");
	assert.equal(cpusBusy("none", undefined, true), SHARE_RUNS, "a share sends the phone");
	assert.equal(cpusBusy("saved", undefined, true), SHARE_RUNS, "a share goes on after the machine ended");
	assert.equal(cpusBusy("running", undefined, true), SAVE_RUNS, "a Save is named first");
	assert.equal(cpusBusy("none", undefined, false), undefined);
	assert.deepEqual(toastFor("cpus refused", `8 CPUs: refused, ${SHARE_RUNS} (at 12.0 s)`), { msg: "8 CPUs: refused, a share is sending your phone; try again when it is done" }, "its toast");
});

test("after a Save ended the session, a change asks once and loads the page at the new count", async () => {
	const s = selector([4, 8], 4, { busy: () => cpusBusy("saved", undefined), saved: true });
	await s.pick("8");
	assert.deepEqual(s.asked, [cpusConfirmText(8, true)], "the question warns that the download links go");
	assert.deepEqual(s.stored, [8]);
	assert.equal(new URL(s.loaded[0]!).searchParams.get("cpus"), "8");
	assert.deepEqual(s.statuses, [], "no refusal line");
});

test("a change while an APK install runs (apkInstall's installing()) is refused too; a Save is named first", async () => {
	(globalThis as { document?: unknown }).document ??= { addEventListener: () => {} };
	let picked: (() => void) | undefined;
	const input = { files: null as unknown, value: "", click: () => {}, addEventListener: (t: string, f: () => void) => { if (t === "change") picked = f; } };
	const apk = apkInstall({
		zone: { contains: () => false, classList: { toggle: () => {}, remove: () => {} } } as unknown as HTMLElement,
		setBusy: () => {}, input: input as unknown as HTMLInputElement, status: () => {}, log: () => {},
	});
	// The install's first guest command never answers: it runs for the rest of the test.
	apk.ready({ exec: () => new Promise(() => {}) } as unknown as KernelHandle);
	input.files = [new File([new Uint8Array(16)], "Etar.apk")];
	picked!();
	await new Promise((r) => setTimeout(r, 10));
	const s = selector([4, 8], 4, { busy: () => cpusBusy("none", apk.installing()) });
	await s.pick("8");
	assert.match(s.statuses[0]![1]!, /^8 CPUs: refused, an APK install runs \(Etar\.apk\); try again when it is done \(at \d+\.\d s\)$/);
	assert.deepEqual([s.asked, s.stored, s.loaded], [[], [], []]);
	assert.equal(cpusBusy("running", "Etar.apk"), SAVE_RUNS);
	assert.equal(cpusBusy("none", undefined), undefined);
});

test("percpuStatus: the kernel's per-CPU allocation failure gives the status line kernel; its boot lines give none", () => {
	const text = "this boot ran out of the kernel's per-CPU memory; reload the page";
	// From a fresh 8-CPU boot's console (2026-12-04), which lost its look service.
	assert.equal(percpuStatus("[   56.375904] percpu: allocation failed, size=12 align=4 atomic=0, failed to allocate new chunk"), text);
	assert.equal(percpuStatus("[   56.444130] percpu: allocation failed, size=4 align=4 atomic=0, failed to allocate new chunk\r"), text);
	assert.deepEqual(toastFor("kernel", text), { msg: "Android ran out of per-CPU memory, so some of its services did not start: reload the page", stay: true }, "the toast");
	for (const l of ["[    0.000000] percpu: max_distance=0x88000 too large for vmalloc space 0x0", "[    0.000000] percpu: Embedded 17 pages/cpu s38616 r0 d31016 u69632",
		"[    0.000000] percpu: wasting 120 pages per chunk", ""])
		assert.equal(percpuStatus(l), null, l);
});

test("cpusConfirmText: the restart sentence, and after a Save a warning that the download links go with it", () => {
	const plain = "Android restarts from its home screen with 8 CPUs.";
	assert.equal(cpusConfirmText(8, false), plain);
	assert.equal(cpusConfirmText(8, true), `${plain} The download links of the Save on this page go away with the restart: download any file that did not download first.`);
});

test("cpusBusy and saveBlocker: a file transfer holds a CPU change and a save", () => {
	assert.equal(cpusBusy("none", undefined, false, FILES_RUN), FILES_RUN);
	assert.equal(saveBlocker({ home: true, fingerDown: false, saving: false, transfer: FILES_RUN }), FILES_RUN);
	assert.equal(cpusBusy("running", undefined, false, FILES_RUN), SAVE_RUNS, "a running save first");
	assert.equal(cpusBusy("none", undefined, true, FILES_RUN), SHARE_RUNS, "a share before a transfer");
	assert.equal(cpusBusy("none", undefined, false, undefined), undefined);
});

const wish = (param: string | null, cores: number | undefined, stored: string | null = null): CpuWish => ({ param, stored, cores });

test("visitCpus: 16 with ?cpus=8 on 8 cores → 8, a fresh boot", () => {
	const c = visitCpus("16", wish("8", 8));
	assert.deepEqual(c, { cpus: 8, why: null, offered: [4, 8] });
	assert.equal(defaultRestore("16", "1440", c.cpus), null);
	assert.deepEqual(visitCpus("15", wish(null, 8, "8")), { cpus: 8, why: null, offered: [4, 8] }, "15's stored 8 too");
});

test("visitCpus: 16 with ?cpus=8 on 4 cores → 4, the set", () => {
	const c = visitCpus("16", wish("8", 4));
	assert.deepEqual(c, { cpus: 4, why: "?cpus=8: 8 CPUs are more than this machine's 4 cores, so 4 CPUs", offered: [4] });
	assert.equal(defaultRestore("16", "1440", c.cpus), "/lineage/v10/16/1440/set.json");
});

test("visitCpus: 17 keeps today's counts", () => {
	assert.deepEqual(visitCpus("17", wish(null, 8)), { cpus: 4, why: null, offered: [4, 8] });
	assert.deepEqual(visitCpus("17", wish("8", 8)), { cpus: 8, why: null, offered: [4, 8] });
	assert.deepEqual(visitCpus("17", wish("8", 4)), { cpus: 4, why: "?cpus=8: 8 CPUs are more than this machine's 4 cores, so 4 CPUs", offered: [4] });
	// Today's: cpusChosen over cpusOffered of its sets' counts, 4 and 8 (CPU_COUNTS), as a fresh boot's and a restore's are.
	for (const w of [wish(null, 16, "8"), wish("16", 16), wish("abc", 8), wish("8", undefined), wish(null, 2), wish("4", 8, "8")]) {
		const offered = cpusOffered(CPU_COUNTS, w.cores);
		assert.deepEqual(visitCpus("17", w), { ...cpusChosen(w.param, w.stored, offered, w.cores), offered }, JSON.stringify(w));
	}
});
