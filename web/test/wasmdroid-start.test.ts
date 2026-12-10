// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The landing's way to Start (src/wasmdroid-start.ts) on a model of the page: a share link's receive comes before the
// set's visit, and android.ts wires it (read as text).
//
//   node --test web/test/wasmdroid-start.test.ts
import test from "node:test";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { ShareCame, startPhone, type StartChoice, type StartSteps } from "../src/wasmdroid-start.ts";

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
	assert.ok(once(src, 'fetch(RES["1440"].set)') && probe.includes('fetch(RES["1440"].set)'), "the 1440p probe only in probe1440");
	assert.ok(visit.includes("probe1440();"), "a visit probes");
	assert.ok(fn("function running(").includes("probe1440();"), "the running phone probes");
	const start = main.indexOf("startPhone(");
	assert.ok(start >= 0 && !main.includes("settle(s, once)"));
	assert.ok(main.indexOf("e instanceof Refused") > start, "a refused download of the fallback visit still stops the landing");
});

test("android.ts: a link opened in the tab stops the running visit only when its receive starts", () => {
	const line = hash.split("\n").find((l) => l.includes("sessionReady.then("));
	assert.ok(line?.includes("if (startReceive()) current?.abort(new ShareCame());"), line);
	assert.ok(between("async function settle(", "async function gpuCheckOf(").includes("instanceof ShareCame) throw ac.signal.reason"));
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
	const at = recv.indexOf('if (out.kind === "received" && isSaved(saved))');
	assert.ok(at >= 0);
	const received = recv.slice(at, recv.indexOf("return null;", at));
	assert.ok(received.includes("void askPersist().then((on) => (facts.persist = on));"));
});

test("android.ts: only a visit sets what is kept, the image's front and the pieces, so a share visit shows no Delete download and fetches no front or pieces", () => {
	for (const want of ["setKept({", "distroFront = ", "piecesToFetch = "]) assert.ok(once(src, want) && visit.includes(want), want);
});
