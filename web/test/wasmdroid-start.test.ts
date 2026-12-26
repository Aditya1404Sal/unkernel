// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The landing's way to Start (src/wasmdroid-start.ts) on a model of the page: a share link's receive comes before the
// set's visit, a visit that stands at Start is stopped by nothing, what each Android version's visit restores
// (src/wasmdroid.ts siteStart), and android.ts wires it (read as text).
//
//   node --test web/test/wasmdroid-start.test.ts
import test from "node:test";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { ANDROID_VERSIONS, VERSIONS } from "../src/android-versions.ts";
import { memoryRefusal } from "../src/android-manifest.ts";
import { siteStart } from "../src/wasmdroid.ts";
import { ResSwitched, ShareCame, settleVisit, startPhone, type SettleSteps, type StartChoice, type StartSteps } from "../src/wasmdroid-start.ts";

const params = (s: string) => new URLSearchParams(s);

test("siteStart: ?fresh=1 → null for every version", () => {
	for (const v of ANDROID_VERSIONS) {
		// Without it, the version's own 1440/4 set restores.
		assert.equal(siteStart(params(""), "1440", v, 4).restore, VERSIONS[v].set["1440"], v);
		for (const res of ["480", "720", "1080", "1440"] as const) {
			for (const cpus of [4, 8] as const) assert.deepEqual(siteStart(params("fresh=1&start=1"), res, v, cpus), { restore: null, auto: true }, `${v} ${res}/${cpus}`);
		}
	}
});
test("siteStart: ?restore= wins for 16", () => {
	assert.equal(siteStart(params(""), "1440", "16", 4).restore, "/lineage/v12/16/1440/set.json", "16's own set without it");
	for (const res of ["1080", "1440"] as const) {
		for (const cpus of [4, 8] as const) assert.deepEqual(siteStart(params("restore=/x/manifest.json"), res, "16", cpus), { restore: "/x/manifest.json", auto: false });
	}
	assert.equal(siteStart(params("restore=/x/manifest.json&fresh=1"), "1440", "16", 4).restore, "/x/manifest.json");
});
test("siteStart: 720p and 480p restore their v12 sets at 4 CPUs and boot fresh at 8, full or lite", () => {
	for (const v of ANDROID_VERSIONS) {
		for (const res of ["480", "720"] as const) {
			const set = `/lineage/v12/${v}/${res}/set.json`;
			assert.deepEqual(siteStart(params(""), res, v, 4), { restore: set, auto: false }, `${v} ${res}/4`);
			assert.deepEqual(siteStart(params("start=1"), res, v, 4, "full"), { restore: set, auto: true }, `${v} ${res}/4 full`);
			assert.deepEqual(siteStart(params(""), res, v, 8), { restore: null, auto: false }, `${v} ${res}/8`);
		}
		assert.equal(siteStart(params(""), "480", v, 4, "lite").restore, v === "17" ? "/lineage/v12/17/480-lite/set.json" : null, `${v} lite`);
		assert.equal(siteStart(params("restore=/x/manifest.json"), "480", v, 4, "lite").restore, "/x/manifest.json", "?restore= still wins");
	}
	assert.equal(siteStart(params(""), "1080", "17", 4, "full").restore, "/lineage/v12/17/1080/set.json", "a full pick at 1080p as before");
});
test("siteStart: 16 at 1080 → a fresh boot", () => {
	assert.deepEqual(siteStart(params(""), "1080", "16", 4), { restore: null, auto: false });
	assert.deepEqual(siteStart(params("start=1"), "1080", "16", 8), { restore: null, auto: true });
	assert.equal(siteStart(params(""), "1440", "16", 8).restore, null, "8 CPUs boot fresh too");
});

/** What a visit of the set asks of the site: its set, snapshot, data disk and the image's front. */
const SET = ["/lineage/v6/1080/set.json", "/lineage/v6/1080/home.kwsnap.gz", "/lineage/v6/1080/data.kwsparse.gz", "/files/distros/front bytes=0-128974847"];
const fromSet = (log: string[]) => log.filter((l) => l.startsWith("/lineage/") || l.startsWith("/files/"));
const tick = async (n = 5) => {
	for (let i = 0; i < n; i++) await new Promise((r) => setImmediate(r));
};

/**
 * The page's steps: a visit logs the set's requests and waits for a press (one deferred, replaced only by a re-arm, as
 * startChoice is); a receive's end clears the receipt, presses Continue for a phone (offerLoaded), then resolves.
 */
function page(o: { continues?: boolean[] } = {}) {
	const log: string[] = [];
	const autos: (StartChoice | null)[] = [];
	const continues = [...(o.continues ?? [])];
	let choose: (c: StartChoice) => void = () => {};
	let pressed!: Promise<StartChoice>;
	const arm = () => {
		pressed = new Promise((resolve) => { choose = resolve; });
	};
	arm();
	let stopVisit: ((e: unknown) => void) | null = null;
	let receipt: Promise<boolean> | null = null;
	let ended: ((phone: boolean) => void) | null = null;
	const steps: StartSteps<string> = {
		receipt: () => receipt,
		settle: (auto) => {
			autos.push(auto);
			log.push(...SET);
			if (auto) return Promise.resolve({ visit: "set", choice: auto });
			return new Promise((resolve, reject) => {
				stopVisit = reject;
				void pressed.then((choice) => resolve({ visit: "set", choice }));
			});
		},
		continues: async () => {
			log.push("continue");
			return continues.shift() ?? true;
		},
		rearm: () => {
			log.push("rearm");
			arm();
		},
		fresh: async (v) => {
			log.push("new from " + v);
		},
	};
	const press = (c: StartChoice) => choose(c);
	const receive = () => {
		receipt = new Promise((resolve) => { ended = resolve; });
	};
	const end = (phone: boolean) => {
		const done = ended!;
		receipt = null;
		if (phone) press("continue");
		done(phone);
	};
	const stop = () => stopVisit?.(new ShareCame());
	return { log, autos, steps, receive, end, press, stop };
}

test("a share link at load: nothing of the set is asked for before the received phone continues", async () => {
	const p = page();
	p.receive();
	const done = startPhone(p.steps, null);
	await tick(20); // the receive runs, and may resume, meanwhile
	assert.deepEqual(p.log, []);
	p.end(true);
	await done;
	assert.deepEqual(p.log, ["continue"]);
	assert.deepEqual(fromSet(p.log), []);
});

test("a receive that ends without a phone (failed after its resumes, expired, used, other tab, Cancel): the set's visit starts only then, and Start waits", async () => {
	const p = page();
	p.receive();
	const done = startPhone(p.steps, null);
	await tick(20);
	assert.deepEqual(p.log, []);
	p.end(false);
	await tick();
	assert.deepEqual(p.log, SET);
	assert.deepEqual(p.autos, [null]);
	p.press("new");
	await done;
	assert.deepEqual(p.log, [...SET, "new from set"]);
});

test("No to the replace question: the visit runs, and Continue continues the browser's older save", async () => {
	const p = page();
	p.receive();
	const done = startPhone(p.steps, null);
	await tick(20);
	assert.deepEqual(p.log, []);
	p.end(false);
	await tick();
	p.press("continue");
	await done;
	assert.deepEqual(p.log, [...SET, "continue"]);
});

test("the received phone does not continue: Start is armed again, then the set's visit runs and waits for a new press", async () => {
	const p = page({ continues: [false] });
	p.receive();
	const done = startPhone(p.steps, null);
	p.end(true);
	await tick();
	assert.deepEqual(p.log, ["continue", "rearm", ...SET]);
	assert.deepEqual(p.autos, [null]);
	p.press("new");
	await done;
	assert.equal(p.log.at(-1), "new from set");
});

test("a share link opened during the visit stops it: nothing more of the set while the receive runs, then its phone continues", async () => {
	const p = page();
	const done = startPhone(p.steps, null);
	await tick();
	assert.deepEqual(p.log, SET);
	p.receive();
	p.stop();
	await tick(20);
	assert.deepEqual(p.log, SET, "one visit");
	p.end(true);
	await done;
	assert.deepEqual(p.log, [...SET, "continue"]);
});

test("a share link during the visit that brings no phone: the visit starts again and Start waits", async () => {
	const p = page();
	const done = startPhone(p.steps, null);
	await tick();
	p.receive();
	p.stop();
	p.end(false);
	await tick();
	assert.deepEqual(p.log, [...SET, ...SET]);
	assert.deepEqual(p.autos, [null, null]);
	p.press("new");
	await done;
});

test("a share link opened at Start: its phone continues once; a Continue that fails arms Start and the visit runs again, no second Continue", async () => {
	const p = page({ continues: [false] });
	const done = startPhone(p.steps, null);
	await tick();
	p.receive();
	p.end(true);
	await tick();
	assert.deepEqual(p.log, [...SET, "continue", "rearm", ...SET]);
	p.press("new");
	await done;
	assert.deepEqual(p.log, [...SET, "continue", "rearm", ...SET, "new from set"]);
});

test("a plain visit is as before: auto new starts a new phone; Next continue that fails arms Start and visits again", async () => {
	const p = page();
	await startPhone(p.steps, "new");
	assert.deepEqual(p.log, [...SET, "new from set"]);
	const q = page({ continues: [false] });
	const done = startPhone(q.steps, "continue");
	await tick();
	assert.deepEqual(q.log, [...SET, "continue", "rearm", ...SET]);
	assert.deepEqual(q.autos, ["continue", null]);
	q.press("new");
	await done;
	assert.equal(q.log.at(-1), "new from set");
});

test("a link that stops a visit Start would press by itself: the press is dropped, and after a receive with no phone the visit waits for Start", async () => {
	const p = page();
	// The first visit (auto "new") downloads until the link stops it.
	let stopFirst: (e: unknown) => void = () => {};
	let first = true;
	const steps: StartSteps<string> = {
		...p.steps,
		settle: (auto) => {
			if (!first) return p.steps.settle(auto);
			first = false;
			p.autos.push(auto);
			p.log.push(...SET);
			return new Promise((_, reject) => { stopFirst = reject; });
		},
	};
	const done = startPhone(steps, "new");
	await tick();
	p.receive();
	stopFirst(new ShareCame());
	p.end(false);
	await tick(20);
	assert.deepEqual(p.log, [...SET, ...SET], "no new phone by itself");
	assert.deepEqual(p.autos, ["new", null]);
	p.press("new");
	await done;
	assert.equal(p.log.at(-1), "new from set");
});

test("a refusal of the visit's download goes to the caller", async () => {
	const e = new Error("resting");
	await assert.rejects(startPhone({ ...page().steps, settle: () => Promise.reject(e) }, null), (x) => x === e);
});

/** A set visit as setVisitFor makes it: its signal is the visit's and its own stop's. */
interface SetVisitModel { res: string; signal: AbortSignal; stop: AbortController }

/**
 * settleVisit on a model of the landing: `current` as android.ts keeps it (onResChosen and the hashchange handler abort
 * it), each visit stored when the test says so, Start's press or a screen switch as the page gives them.
 */
function landing() {
	const p = { current: null as AbortController | null, res: "1080", offered: false, ready: 0, visits: [] as SetVisitModel[], left: [] as SetVisitModel[] };
	let stored: () => void = () => {};
	let choose: (c: StartChoice) => void = () => {};
	const startChoice = new Promise<StartChoice>((resolve) => { choose = resolve; });
	let wake: () => void = () => {};
	let onReady = () => {};
	const steps: SettleSteps<SetVisitModel, string> = {
		res: () => p.res,
		visit: (res, signal) => {
			const stop = new AbortController();
			const v = { res, signal: AbortSignal.any([signal, stop.signal]), stop };
			p.visits.push(v);
			return new Promise((resolve, reject) => {
				signal.addEventListener("abort", () => reject(new Error("the download stopped")), { once: true });
				stored = () => resolve(v);
			});
		},
		running: (ac) => void (p.current = ac),
		ready: () => {
			p.ready++;
			onReady();
		},
		offered: () => p.offered,
		pressed: () => Promise.race([startChoice, new Promise<"res">((resolve) => { wake = () => resolve("res"); })]),
		left: (v) => {
			p.left.push(v);
			v.stop.abort(new ResSwitched());
		},
	};
	return {
		p, steps,
		stored: () => stored(),
		press: (c: StartChoice) => choose(c),
		switchRes: (res: string) => {
			p.res = res;
			p.current?.abort(new ResSwitched());
			wake();
		},
		shareCame: () => p.current?.abort(new ShareCame()),
		whenReady: (f: () => void) => void (onReady = f),
	};
}
/** SetRestorer.restore's answer to its signal: an aborted one is refused. */
const restore = (signal: AbortSignal) => (signal.aborted ? Promise.reject(new Error("aborted")) : Promise.resolve("restored"));

test("settleVisit: a share link opened at Start leaves the standing visit's signal unaborted, and a Start after it restores", async () => {
	const l = landing();
	const done = settleVisit(l.steps, null);
	await tick();
	l.stored();
	await tick();
	assert.equal(l.p.ready, 1);
	assert.equal(l.p.current, null, "nothing to stop once the visit stands");
	const v = l.p.visits[0]!;
	l.shareCame();
	assert.equal(v.signal.aborted, false);
	// The receive brought no phone (used, gone, Cancel, No): Start is pressed.
	l.press("new");
	const got = await done;
	assert.equal(got.visit, v);
	assert.equal(got.choice, "new");
	assert.equal(await restore(got.visit.signal), "restored");
	assert.deepEqual(l.p.left, []);
});

test("settleVisit: a share link during the download stops the visit (ShareCame)", async () => {
	const l = landing();
	const done = settleVisit(l.steps, null);
	await tick();
	l.shareCame();
	await assert.rejects(done, (e) => e instanceof ShareCame);
	assert.equal(l.p.visits[0]!.signal.aborted, true);
	assert.equal(l.p.ready, 0);
});

test("settleVisit: a screen switch during the download starts the visit again; one at Start leaves the visit that stood (its switch file goes)", async () => {
	const l = landing();
	const done = settleVisit(l.steps, null);
	await tick();
	l.switchRes("1440");
	await tick();
	assert.deepEqual(l.p.visits.map((v) => v.res), ["1080", "1440"]);
	assert.ok(l.p.visits[0]!.signal.reason instanceof ResSwitched);
	l.stored();
	await tick();
	const stood = l.p.visits[1]!;
	assert.equal(stood.signal.aborted, false);
	l.switchRes("1080");
	await tick();
	assert.deepEqual(l.p.left, [stood]);
	assert.ok(stood.signal.reason instanceof ResSwitched, "its signal's abort drops the switch file");
	assert.deepEqual(l.p.visits.map((v) => v.res), ["1080", "1440", "1080"]);
	l.stored();
	await tick();
	l.press("continue");
	const got = await done;
	assert.equal(got.visit, l.p.visits[2]);
	assert.equal(got.choice, "continue");
	assert.equal(got.visit.signal.aborted, false);
	assert.deepEqual(l.p.left, [stood]);
});

test("settleVisit: a switch between the visit's end and the wait for Start is not lost", async () => {
	const l = landing();
	// The switch lands while the visit stands, before the press is waited for: no controller runs then.
	l.whenReady(() => {
		l.whenReady(() => {});
		l.switchRes("1440");
	});
	const done = settleVisit(l.steps, null);
	await tick();
	l.stored();
	await tick();
	assert.deepEqual(l.p.visits.map((v) => v.res), ["1080", "1440"]);
	assert.deepEqual(l.p.left, [l.p.visits[0]]);
	l.stored();
	await tick();
	l.press("new");
	assert.equal((await done).visit.res, "1440");
});

test("settleVisit: auto new presses Start unless a save is offered; auto continue only while one is; a failed visit goes to the caller", async () => {
	const a = landing();
	const first = settleVisit(a.steps, "new");
	await tick();
	a.stored();
	assert.deepEqual(await first, { visit: a.p.visits[0], choice: "new" });
	assert.equal(a.p.current, null);
	const b = landing();
	b.p.offered = true;
	const second = settleVisit(b.steps, "new");
	await tick();
	b.stored();
	await tick();
	assert.equal(b.p.ready, 1, "waits for a press");
	b.press("new");
	assert.equal((await second).choice, "new");
	const c = landing();
	c.p.offered = true;
	const third = settleVisit(c.steps, "continue");
	await tick();
	c.stored();
	assert.equal((await third).choice, "continue");
	const e = new Error("refused");
	await assert.rejects(settleVisit({ ...landing().steps, visit: () => Promise.reject(e) }, "new"), (x) => x === e);
});

const src = readFileSync(new URL("../src/android.ts", import.meta.url), "utf8");
const between = (from: string, to: string) => {
	const a = src.indexOf(from);
	assert.ok(a >= 0, from);
	const b = src.indexOf(to, a);
	assert.ok(b > a, to);
	return src.slice(a, b);
};
/** A top-level function's text, from `head` to its closing brace. */
const fn = (head: string) => between(head, "\n}\n");
const once = (s: string, want: string) => s.split(want).length - 1 === 1;
const main = between("async function main(", "function closeLoad(");
const visit = between("async function visitFor(", "let choose");
const recv = between("function startReceive(", "function reloadKeepingShare(");
const hash = src.slice(src.indexOf('addEventListener("hashchange"'));

test("android.ts: a link's one-set choices are stored before the screen and the CPU wish are read", () => {
	const at = src.indexOf("linkChoices(version, visitVersion.store, { res: localStorage.getItem(RES_KEY), cpus: localStorage.getItem(CPUS_KEY) })");
	assert.ok(at > 0 && at > src.indexOf("const visitVersion = versionOf("), "after the version is chosen");
	assert.ok(at < src.indexOf("const cpuWish: CpuWish") && at < src.indexOf("?? storedRes());"), "before the CPU wish and the screen");
	assert.match(src, /if \(linkSet\) \{\n\ttry \{\n\t\tlocalStorage\.setItem\(RES_KEY, linkSet\.res\);\n\t\tlocalStorage\.setItem\(CPUS_KEY, String\(linkSet\.cpus\)\);/);
});

test("android.ts: a load with a share link asks nothing of /lineage/ before its phone", () => {
	const at = main.indexOf("const shareAtLoad = !!shareSecret;");
	assert.ok(at >= 0 && at < main.indexOf("siteGpu()"), "shareAtLoad before the set's GPU check");
	// Every call in main, not only the first.
	const lines = main.split("\n");
	const gpuLines = lines.filter((l) => l.includes("siteGpu("));
	assert.ok(gpuLines.length > 0 && gpuLines.every((l) => l.includes("!shareAtLoad")), "no GPU check of the set at a share load");
	const probeLines = lines.filter((l) => l.includes("probe1440("));
	assert.ok(probeLines.length > 0 && probeLines.every((l) => l.includes("if (!shareAtLoad) probe1440();")), "no 1440p probe at a share load");
	const probe = fn("function probe1440(");
	assert.ok(once(src, "fetch(set1440)") && probe.includes("fetch(set1440)") && probe.includes('VERSIONS[version].set["1440"]'), "the version's 1440p probe only in probe1440");
	assert.ok(visit.includes("probe1440();"), "a visit probes");
	assert.ok(fn("function running(").includes("probe1440();"), "the running phone probes");
	const start = main.indexOf("startPhone(");
	assert.ok(start >= 0 && !main.includes("settle(s, once)"));
	assert.ok(main.indexOf("e instanceof Refused") > start, "a refused download of the fallback visit still stops the landing");
});

test("android.ts: a link opened in the tab stops the running visit only when its receive starts", () => {
	const line = hash.split("\n").find((l) => l.includes("sessionReady.then("));
	assert.ok(line?.includes("if (startReceive()) current?.abort(new ShareCame());"), line);
});

test("android.ts: the visits until Start are settleVisit's, `current` is only its running visit, and a visit left at Start drops its switch file", () => {
	const settle = fn("function settle(");
	assert.ok(settle.includes("return settleVisit<Visit, Res>({"));
	assert.ok(settle.includes("res: visitRes,"));
	assert.ok(settle.includes("visit: (res, signal) => visitFor(s, res, visitVariant, signal),"));
	assert.ok(settle.includes("running: (ac) => void (current = ac),"));
	assert.ok(settle.includes("left: (v) => v.set?.stop.abort(new ResSwitched()),"));
	assert.ok(settle.includes("resWake = () => resolve(\"res\")"));
	// Nothing else sets `current`, so a link or a switch at Start cannot reach a standing visit's signal.
	assert.deepEqual(src.match(/\bcurrent = /g), ["current = "]);
	const res = fn("function onResChosen(");
	assert.ok(res.includes("current?.abort(new ResSwitched());") && res.indexOf("resWake?.();") > res.indexOf("current?.abort("));
	// A set visit's restore at Start runs on the visit's signal.
	assert.ok(fn("async function restoreSet(").includes("const stop = AbortSignal.any([v.signal, signal]);"));
	assert.ok(fn("async function setVisitFor(").includes("signal: AbortSignal.any([signal, stop.signal])"));
});

test("android.ts: a visit holds the store, its one prune through holdStore, before it downloads", () => {
	const at = visit.indexOf("await holdTheStore(");
	assert.ok(at >= 0, "visitFor holds the store");
	assert.ok(visit.indexOf("storeItems(") > at, "storeItems(");
	assert.ok(!visit.includes("await prune("), "no prune of its own");
});

test("android.ts: a visit's kind comes from its address (lite=1, a new tab's), and a lite visit runs at LITE's screen and CPUs and its kind's memory", () => {
	assert.ok(once(src, "const visitVariant: Variant = visitKind(version, q, newTab?.variant ?? null, storedKindChoice);"));
	assert.ok(src.indexOf("const visitVariant: Variant") < src.indexOf("const cpuWish: CpuWish"), "decided before the CPU wish");
	assert.ok(src.includes('const cpuWish: CpuWish = { param: visitVariant === "lite" ? String(LITE.cpus) : q.get("cpus"),'), "4 CPUs");
	assert.ok(once(src, 'const visitRes = (): Res => (visitVariant === "lite" ? LITE.res : androidUi.get().res);'));
	assert.ok(once(src, 'setRes(visitVariant === "lite" ? LITE.res : newTab?.res ?? storedRes());'), "a new tab's size, else the stored one");
	assert.ok(src.includes("kind: visitVariant })"), "the landing knows the visit's kind (New phone in a new tab)");
	const make = fn("async function create(");
	assert.ok(make.includes("const memoryMiB = machineMiB(restore, phoneKind, fullMiB);"));
	assert.ok(make.includes("memoryMiB, vsock: true, cmdline: lineageCmdline(restore ? null : visitorNight(), DPI, !restore && phoneKind === \"lite\"),"), "the lite switch on a fresh lite boot only");
	assert.ok(make.includes("holdMachine(navigator.locks, androidUi.get().debug.phone, cpus, memoryMiB)"), "its memory's lock with its CPUs'");
	assert.ok(make.includes("phoneMiB = memoryMiB;"));
	assert.ok(!/\bMEMORY_MIB\b/.test(src), "no page-wide memory");
	assert.ok(fn("async function boot(").includes("${machineMiB(undefined, phoneKind, fullMiB)} MiB"));
});

test("android.ts: a continued lite phone is held to Android 17 at 480p on 4 CPUs, as a lite file and a lite share are, before it runs", () => {
	const go = fn("async function continueTo(");
	const at = go.indexOf("const refused = memoryRefusal(m) ?? liteRefusal(m, version);");
	assert.ok(at >= 0 && at < go.indexOf("enterPhone("), "refused before the phone is entered");
	// A share's check holds it the same way (receivedRefusal), a file's loadFile (wasmdroid-file.ts).
	assert.ok(recv.includes("receivedRefusal(m, version, builds)"));
});

test("android.ts: a plain ?restore= whose memory is not the visit's kind's is refused, and the visit boots fresh as at any refusal", () => {
	const plan = visit.indexOf("const p = planOf(");
	const kind = visit.indexOf('const kind = r.m.snapshot.encoding === "kwpset" ? null : memoryRefusal({ memoryMiB: r.m.memoryMiB, variant });');
	assert.ok(plan >= 0 && kind > plan, "after the manifest's own checks");
	assert.ok(visit.indexOf("if (kind) throw kind;", kind) > kind && visit.indexOf("if (kind) throw kind;", kind) < visit.indexOf("setVisitFor(r, res, variant, signal)"), "before any plan of its files");
	assert.ok(visit.indexOf("fallback = notRestored(e);", kind) > kind, "the refusal is the fresh boot's reason");
	// A lite visit refuses a full snapshot's 2048 MiB, a full visit a lite one's 1536 MiB.
	assert.match(memoryRefusal({ memoryMiB: 2048, variant: "lite" })?.message ?? "", /^the saved lite phone has 2048 MiB/);
	assert.match(memoryRefusal({ memoryMiB: 1536, variant: "full" })?.message ?? "", /^the saved phone has 1536 MiB/);
	assert.equal(memoryRefusal({ memoryMiB: 1536, variant: "lite" }), null);
	assert.equal(memoryRefusal({ memoryMiB: 2048, variant: "full" }), null);
});

test("android.ts: a receive's end is the visit's receipt", () => {
	assert.ok(recv.includes("shareEnd = got.then("));
	const offer = recv.indexOf("offerLoaded(saved, gpu)");
	assert.ok(offer > 0);
	const first = recv.indexOf("shareEnd = null");
	assert.ok(first >= 0 && first < offer, "cleared before the offer presses Continue");
	const runs = recv.indexOf("receiveRuns = false");
	assert.ok(runs > offer && recv.indexOf("shareEnd = null", runs) > runs, "cleared again at the end, on every path");
	assert.ok(recv.includes("return brought;"));
	const brought = recv.indexOf("brought = true");
	assert.ok(brought >= 0 && brought < offer);
});

test("android.ts: a throw in the receive's last step still ends its receipt, with what it brought", () => {
	const last = recv.indexOf("return brought;");
	assert.ok(last >= 0 && recv.indexOf("}).catch(() => brought);", last) > last);
});

test("android.ts: a share load that gets its phone asks to keep the browser's storage, as a visit does", () => {
	const at = recv.indexOf('if (out.kind === "received" && isSaved(saved) && into.k');
	assert.ok(at >= 0);
	const received = recv.slice(at, recv.indexOf("return null;", at));
	assert.ok(received.includes("void askPersist().then((on) => (facts.persist = on));"));
});

test("android.ts: a visit restores its version's own set at the count decided before any fetch, with its version's sets index and gpu.json", () => {
	assert.ok(once(src, "visitCpus(version, cpuWish)"), "the visit's count, decided once");
	assert.ok(visit.includes("siteStart(q, res, version, visitCounts.cpus, variant)"), "the visit's set");
	assert.ok(fn("async function setVisitFor(").includes("const id = setIdOf(res, r.cpus.cpus, variant)"), "the set of the visit's kind");
	assert.ok(visit.includes("setVisitFor(r, res, variant, signal)"), "the visit's kind to its set");
	assert.ok(main.includes("siteStart(q, visitRes(), version, visitCounts.cpus, visitVariant)"), "the GPU check's set");
	assert.ok(visit.includes("offered: visitCounts.offered"), "15 and 16 offer a fresh boot's counts after their set's restore");
	assert.ok(fn("async function setVisitFor(").includes("new URL(VERSIONS[version].sets, PAGE)"), "the version's sets index");
	assert.ok(once(src, "readSavedGpu(savedGpuUrl(version))"), "the version's gpu.json");
	assert.ok(!src.includes("/lineage/v9/") && !src.includes("/lineage/v12/17/"), "no path of 17's in the page");
});

test("android.ts: only a visit sets what is kept, the image's front and the pieces, so a share visit shows no Delete download and fetches no front or pieces", () => {
	for (const want of ["setKept({", "distroFront = ", "piecesToFetch = "]) assert.ok(once(src, want) && visit.includes(want), want);
});
