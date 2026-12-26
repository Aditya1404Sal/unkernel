// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// Which phone a tab runs (src/tab-phone.ts): the drawer's phone, else the newest saved phone of the version that this
// page runs and no tab runs, else the update card of the newest free phone of another build (pre-v11 or not), else a new
// phone; and the claim of its lock, so two tabs that start at once never run one phone (a reload's own phone asked again
// a few times). A new tab's address that asks for a new phone (newTabHref, takeNewTab), a new phone's lock until the tab
// takes it (phoneClaim), the drawer's Open in a new tab (openHref: the phone's id in the fragment, which never reaches a server,
// taken by android.html's first script), and the tab's phone let go at the machine's end once its saves settled (releaseAfter).
//
//   node --test web/test/tab-phone.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { lockOf } from "../src/android-versions.ts";
import { PHONE_N_KEY, savedLock } from "../src/phone-locks.ts";
import { LEGACY, phoneLock, type PhoneEntry, type PhoneKey } from "../src/saved-phones.ts";
import { readFileSync } from "node:fs";
import { runInContext, runInNewContext } from "node:vm";
import { AgentError } from "../src/agent-error.ts";
import { AGENT_TABS_MAX, OPEN_KEY, TAB_PHONE_KEY, agentLock, claimAgentPhone, claimOpened, claimPhone, newKey, newTabHref, openHref, phoneClaim, pickPhone, releaseAfter, takeNewTab, type TabPick } from "../src/tab-phone.ts";
import { fakeLocks, heldNow, hold, settle } from "./fake-locks.ts";
import { saveManifest } from "./save-manifest.ts";

const A = "0123456789abcdef", B = "fedcba9876543210", C = "00000000000000c0";

/** A listed phone by hand: saved `made`, or one this page cannot read. */
const entry = (id: string, made: string | null, name = `phone-${id.slice(0, 4)}`): PhoneEntry => ({
	key: { v: "17", id }, info: { name, setup: null },
	saved: made === null ? { unreadable: "damaged" } : { manifest: saveManifest({ made }), slot: "a" },
});
const OLD = entry(A, "2026-12-10T08:00:00Z"), NEW = entry(B, "2026-12-18T08:00:00Z"), MID = entry(C, "2026-12-14T08:00:00Z");
const nobody = () => false;
const all = () => true;
const idOf = (p: TabPick) => (p.kind === "new" ? "new" : `${p.kind} ${p.entry.key.id}`);

test("pickPhone: the newest saved phone of this version that fits and no tab runs", () => {
	assert.equal(idOf(pickPhone({ phones: [OLD, NEW, MID], runs: nobody, fits: all, sameBuild: all, open: null })), `continue ${B}`);
	// The newest runs in another tab: the next newest.
	const runs = (k: PhoneKey) => k.id === B;
	assert.equal(idOf(pickPhone({ phones: [NEW, MID, OLD], runs, fits: all, sameBuild: all, open: null })), `continue ${C}`);
	// A phone this page cannot read is never continued.
	assert.equal(idOf(pickPhone({ phones: [entry(B, null), OLD], runs: nobody, fits: all, sameBuild: all, open: null })), `continue ${A}`);
});

test("pickPhone: the drawer's phone (OPEN_KEY) first when no tab runs it", () => {
	assert.equal(idOf(pickPhone({ phones: [NEW, MID, OLD], runs: nobody, fits: all, sameBuild: all, open: A })), `continue ${A}`);
	// Another tab runs it: the newest free one, as without it.
	assert.equal(idOf(pickPhone({ phones: [NEW, MID, OLD], runs: (k) => k.id === A, fits: all, sameBuild: all, open: A })), `continue ${B}`);
	// An id no listed phone has.
	assert.equal(idOf(pickPhone({ phones: [NEW, OLD], runs: nobody, fits: all, sameBuild: all, open: C })), `continue ${B}`);
});

test("pickPhone: every phone runs elsewhere, or none is saved: a new phone", () => {
	assert.equal(idOf(pickPhone({ phones: [NEW, MID, OLD], runs: all, fits: all, sameBuild: all, open: A })), "new");
	assert.equal(idOf(pickPhone({ phones: [], runs: nobody, fits: all, sameBuild: all, open: null })), "new");
	assert.equal(idOf(pickPhone({ phones: [entry(A, null)], runs: nobody, fits: all, sameBuild: all, open: null })), "new");
});

test("pickPhone: only the pre-v11 phone of another build: other-build", () => {
	const legacy = entry(LEGACY, "2026-12-01T08:00:00Z");
	const otherBuild = (e: PhoneEntry) => e.key.id !== LEGACY;
	assert.equal(idOf(pickPhone({ phones: [legacy], runs: nobody, fits: otherBuild, sameBuild: otherBuild, open: null })), `other-build ${LEGACY}`);
	// A phone of this page's build comes first.
	assert.equal(idOf(pickPhone({ phones: [legacy, OLD], runs: nobody, fits: otherBuild, sameBuild: otherBuild, open: null })), `continue ${A}`);
	// The pre-v11 phone is never run here, even of this page's build; one a /v10/ tab runs gets no card.
	assert.equal(idOf(pickPhone({ phones: [legacy], runs: nobody, fits: all, sameBuild: all, open: LEGACY })), "new");
	assert.equal(idOf(pickPhone({ phones: [legacy], runs: (k) => k.id === LEGACY, fits: otherBuild, sameBuild: otherBuild, open: null })), "new");
});

test("pickPhone: a v11 phone of another build, with none that runs here: other-build (its update card), the newest", () => {
	const none = () => false;
	assert.equal(idOf(pickPhone({ phones: [OLD, NEW, MID], runs: nobody, fits: none, sameBuild: none, open: null })), `other-build ${B}`);
	assert.equal(idOf(pickPhone({ phones: [NEW], runs: (k) => k.id === B, fits: none, sameBuild: none, open: null })), "new", "one another tab runs: no card");
	const onlyA = (e: PhoneEntry) => e.key.id === A;
	assert.equal(idOf(pickPhone({ phones: [NEW, OLD], runs: nobody, fits: onlyA, sameBuild: onlyA, open: null })), `continue ${A}`, "a phone this page runs comes first");
	const legacy = entry(LEGACY, "2026-12-01T08:00:00Z");
	assert.equal(idOf(pickPhone({ phones: [legacy, MID], runs: nobody, fits: none, sameBuild: none, open: null })), `other-build ${C}`, "the newest, pre-v11 or not");
});

test("pickPhone: a phone of this page's build that does not fit (its kind or memory) gets no card, as before; the pre-v11 one still does", () => {
	const none = () => false;
	assert.equal(idOf(pickPhone({ phones: [NEW], runs: nobody, fits: none, sameBuild: all, open: null })), "new");
	assert.equal(idOf(pickPhone({ phones: [NEW, OLD], runs: nobody, fits: none, sameBuild: (e) => e.key.id === B, open: null })), `other-build ${A}`, "only the one of another build");
	const legacy = entry(LEGACY, "2026-12-01T08:00:00Z");
	assert.equal(idOf(pickPhone({ phones: [legacy], runs: nobody, fits: none, sameBuild: all, open: null })), `other-build ${LEGACY}`);
	// The landing's claim: sameBuild is the build alone (kernel, image, GL renderer), never the kind or memory.
	const page = readFileSync(new URL("../src/android.ts", import.meta.url), "utf8");
	assert.match(page, /const pageBuild = \(e: PhoneEntry\): boolean => !!served && isSaved\(e\.saved\) && !saveBuildMismatch\(e\.saved\.manifest, served\);/);
	assert.match(page, /const claim = agentGot \?\? await claimPhone\(\{\n\t\tv: version, locks, fits: pageRuns, sameBuild: pageBuild, open: open\.id,/);
});

test("pickPhone: a phone that does not fit (another build or memory) is never continued", () => {
	const fits = (e: PhoneEntry) => e.key.id !== B;
	assert.equal(idOf(pickPhone({ phones: [NEW, OLD], runs: nobody, fits, sameBuild: fits, open: B })), `continue ${A}`);
	assert.equal(idOf(pickPhone({ phones: [NEW], runs: nobody, fits, sameBuild: fits, open: null })), `other-build ${B}`);
});

/** A randomness that gives the bytes of `ids` in turn. */
function ids(...hex: string[]) {
	let i = 0;
	return (a: Uint8Array<ArrayBuffer>) => {
		const h = hex[i++ % hex.length]!;
		for (let j = 0; j < a.length; j++) a[j] = parseInt(h.slice(2 * j, 2 * j + 2), 16);
		return a;
	};
}

test("claimPhone: two tabs that pick the same saved phone at once: one continues it, the other starts a new phone", async () => {
	const locks = fakeLocks();
	const list = async () => [OLD];
	const [one, two] = await Promise.all([
		claimPhone({ v: "17", locks, list, fits: all, sameBuild: all, open: null, rand: ids(B) }),
		claimPhone({ v: "17", locks, list, fits: all, sameBuild: all, open: null, rand: ids(C) }),
	]);
	const picks = [one, two].map((r) => idOf(r.pick)).sort();
	assert.deepEqual(picks, [`continue ${A}`, "new"]);
	const fresh = one.pick.kind === "new" ? one : two;
	assert.notEqual(fresh.key.id, A);
	assert.deepEqual(await heldNow(locks), [`${savedLock("17", A)} exclusive`, `${savedLock("17", fresh.key.id)} exclusive`].sort());
	one.held.release();
	two.held.release();
	await settle();
	assert.deepEqual(await heldNow(locks), []);
});

test("claimPhone: a new phone gets a new id and holds its lock", async () => {
	const locks = fakeLocks();
	// The first id another tab's new phone holds already: the next one.
	const other = await hold(locks, savedLock("17", B));
	const r = await claimPhone({ v: "17", locks, list: async () => [], fits: all, sameBuild: all, open: null, rand: ids(B, C) });
	assert.equal(r.pick.kind, "new");
	assert.deepEqual(r.key, { v: "17", id: C });
	assert.deepEqual(await heldNow(locks), [`${savedLock("17", B)} exclusive`, `${savedLock("17", C)} exclusive`].sort());
	// A tab started for a new phone (Next "start") claims one at once, the saved one stays free.
	const s = await claimPhone({ v: "17", locks, list: async () => [OLD], fits: all, sameBuild: all, open: A, start: true, rand: ids(A, "0000000000000a11") });
	assert.equal(s.pick.kind, "new");
	assert.notEqual(s.key.id, A, "a new id is never a listed phone's");
	assert.ok(!(await heldNow(locks)).includes(`${savedLock("17", A)} exclusive`));
	// The pre-v11 phone of another build: the update card, and the tab's own new phone; lockOf stays free for /v10/.
	const legacy = entry(LEGACY, "2026-12-01T08:00:00Z");
	const o = await claimPhone({ v: "17", locks, list: async () => [legacy], fits: () => false, sameBuild: () => false, open: null });
	assert.equal(o.pick.kind, "other-build");
	assert.match(o.key.id, /^[0-9a-f]{16}$/);
	assert.ok((await heldNow(locks)).includes(`${phoneLock(o.key)} exclusive`));
	assert.ok(!(await heldNow(locks)).some((l) => l.startsWith(lockOf("17"))));
	// A v11 phone of another build: its card, a new id for the tab, and its own lock stays free for /v11/.
	const v11 = await claimPhone({ v: "17", locks, list: async () => [OLD], fits: () => false, sameBuild: () => false, open: null, rand: ids("00000000000000d0") });
	assert.equal(idOf(v11.pick), `other-build ${A}`);
	assert.deepEqual(v11.key, { v: "17", id: "00000000000000d0" });
	assert.ok(!(await heldNow(locks)).includes(`${savedLock("17", A)} exclusive`));
	// One of this page's build that does not fit: no card.
	const mine = await claimPhone({ v: "17", locks, list: async () => [OLD], fits: () => false, sameBuild: all, open: null, rand: ids("00000000000000e0") });
	assert.equal(mine.pick.kind, "new");
	for (const h of [r.held, s.held, o.held, v11.held, mine.held]) h.release();
	other();
});

test("claimPhone: the opened phone the page before still holds (a reload) is asked again a few times, then continued", async () => {
	const locks = fakeLocks();
	const before = await hold(locks, savedLock("17", A));
	setTimeout(before, 30);
	const r = await claimPhone({ v: "17", locks, list: async () => [OLD, NEW], fits: all, sameBuild: all, open: A, pauseMs: 20 });
	assert.equal(idOf(r.pick), `continue ${A}`);
	r.held.release();
	await settle();
	// Another tab runs it all along: after the tries, the newest free phone.
	const other = await hold(locks, savedLock("17", A));
	const t0 = Date.now();
	const s = await claimPhone({ v: "17", locks, list: async () => [OLD, NEW], fits: all, sameBuild: all, open: A, tries: 3, pauseMs: 10 });
	assert.equal(idOf(s.pick), `continue ${B}`);
	assert.ok(Date.now() - t0 >= 20, "two pauses");
	// No opened phone: no pause, even when the only phone runs elsewhere.
	const t1 = Date.now();
	const u = await claimPhone({ v: "17", locks, list: async () => [OLD], fits: all, sameBuild: all, open: null, tries: 3, pauseMs: 1000, rand: ids(C) });
	assert.equal(idOf(u.pick), "new");
	assert.ok(Date.now() - t1 < 500);
	for (const h of [s.held, u.held]) h.release();
	other();
});

test("claimOpened: the phone the landing's drawer starts, with its lock, never the newest; none while another tab runs it or when this page cannot run it", async () => {
	const locks = fakeLocks();
	const got = await claimOpened({ locks, phones: [OLD, NEW], fits: all, open: A, tries: 1 });
	assert.equal(got?.entry.key.id, A);
	assert.deepEqual(await heldNow(locks), [`${savedLock("17", A)} exclusive`], "its lock, and the newest stays free");
	got!.held.release();
	await settle();
	const other = await hold(locks, savedLock("17", A));
	assert.equal(await claimOpened({ locks, phones: [OLD, NEW], fits: all, open: A, tries: 1 }), null);
	assert.deepEqual(await heldNow(locks), [`${savedLock("17", A)} exclusive`], "no other phone taken instead");
	other();
	await settle();
	assert.equal(await claimOpened({ locks, phones: [OLD, NEW], fits: (e) => e.key.id !== A, open: A, tries: 1 }), null, "another build or memory");
	assert.equal(await claimOpened({ locks, phones: [entry(C, null)], fits: all, open: C, tries: 1 }), null, "unreadable");
	assert.deepEqual(await heldNow(locks), []);
});

/** A Storage over map `m`. */
const storageOf = (m: Map<string, string>) => ({ getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) });

test("New phone in a new tab: the address asks for a new phone, read once and taken out of the address bar with any copy of this tab's keys", () => {
	assert.equal(newTabHref("/v11/", "16"), "/v11/?android=16&new=1");
	const session = new Map([[PHONE_N_KEY, "1"], [TAB_PHONE_KEY, A], [OPEN_KEY, B], ["other", "x"]]);
	const replaced: Array<[unknown, string]> = [];
	const history = { state: { s: 1 }, replaceState: (state: unknown, _t: string, url: string) => void replaced.push([state, url]) };
	const g = (href: string) => ({ location: { href }, history, sessionStorage: storageOf(session) });
	assert.deepEqual(takeNewTab(g("https://wasmdroid.dev/v11/?android=16&new=1#x")), { res: null, variant: "full" });
	assert.deepEqual(replaced, [[{ s: 1 }, "/v11/?android=16#x"]]);
	assert.deepEqual([...session], [["other", "x"]], "a copied number, phone or open phone goes");
	// A plain load, or another value: nothing changes.
	session.set(PHONE_N_KEY, "1");
	assert.equal(takeNewTab(g("https://wasmdroid.dev/v11/?android=16")), null);
	assert.equal(takeNewTab(g("https://wasmdroid.dev/v11/?new=0")), null);
	assert.equal(replaced.length, 1);
	assert.equal(session.get(PHONE_N_KEY), "1");
});

test("newTabHref: carries size and kind, and takeNewTab gives them back once", () => {
	assert.equal(newTabHref("/v12/", "17", { res: "480", variant: "lite" }), "/v12/?android=17&new=1&screen=480&lite=1");
	assert.equal(newTabHref("/v12/", "17", { res: "720" }), "/v12/?android=17&new=1&screen=720");
	assert.equal(newTabHref("/v12/", "16", { res: "1440", variant: "full" }), "/v12/?android=16&new=1&screen=1440");
	assert.equal(newTabHref("/v12/", "17", {}), "/v12/?android=17&new=1");
	const replaced: string[] = [];
	let href = "";
	const g = { get location() { return { href }; }, history: { state: null, replaceState: (_s: unknown, _t: string, url: string) => { replaced.push(url); href = `https://wasmdroid.dev${url}`; } }, sessionStorage: storageOf(new Map()) };
	href = `https://wasmdroid.dev${newTabHref("/v12/", "17", { res: "480", variant: "lite" })}`;
	assert.deepEqual(takeNewTab(g), { res: "480", variant: "lite" });
	assert.deepEqual(replaced, ["/v12/?android=17&lite=1"], "new and screen leave the address bar; lite=1 stays, so Restart runs a lite phone again");
	assert.equal(takeNewTab(g), null, "once");
	for (const memoryMiB of [2048, 3072, 4096]) {
		href = `https://wasmdroid.dev${newTabHref("/v12/", "17", { res: "720", variant: "full", memoryMiB })}`;
		assert.deepEqual(takeNewTab(g), { res: "720", variant: "full" });
		assert.equal(replaced.at(-1), `/v12/?android=17&memory=${memoryMiB}`);
	}
	// The relay's address for an AI's tab names the same two; a screen the site does not run is none.
	href = "https://wasmdroid.dev/?android=17&new=1&agent=1&screen=480&lite=1&wisp=ws://127.0.0.1:6001/#ai=x";
	assert.deepEqual(takeNewTab(g), { res: "480", variant: "lite" });
	assert.equal(replaced.at(-1), "/?android=17&agent=1&lite=1&wisp=ws%3A%2F%2F127.0.0.1%3A6001%2F#ai=x");
	for (const [q, want] of [["screen=1080", { res: "1080", variant: "full" }], ["screen=999&lite=0", { res: null, variant: "full" }], ["lite=1", { res: null, variant: "lite" }]] as const) {
		href = `https://wasmdroid.dev/v12/?android=17&new=1&${q}`;
		assert.deepEqual(takeNewTab(g), want, q);
	}
});

/**
 * android.html's first script run in a vm context at https://wasmdroid.dev/v11/?android=16 with `hash`, over a
 * sessionStorage of `session` (`refused`: each call throws): its replaceState calls, its window.stop() and
 * location.replace() calls (`nav`) and the context.
 */
function firstScript(hash: string, session: Map<string, string>, refused = false) {
	const html = readFileSync(new URL("../android.html", import.meta.url), "utf8");
	const at = html.indexOf("<script>");
	const code = html.slice(at + "<script>".length, html.indexOf("</script>", at));
	const replaced: unknown[][] = [], nav: string[][] = [], state = { page: 1 };
	const no = () => { throw new DOMException("denied", "SecurityError"); };
	const sessionStorage = refused ? { getItem: no, setItem: no, removeItem: no } : storageOf(session);
	const location = { hash, origin: "https://wasmdroid.dev", pathname: "/v11/", search: "?android=16", replace: (u: string) => void nav.push(["replace", u]) };
	const ctx: Record<string, unknown> = { location, sessionStorage, history: { state, replaceState: (...a: unknown[]) => void replaced.push(a) }, stop: () => void nav.push(["stop"]) };
	ctx.window = ctx;
	runInNewContext(code, ctx);
	const statics = runInContext("[RegExp.input, RegExp.lastMatch, RegExp.$1].join(' ')", ctx) as string;
	return { ctx, replaced, nav, state, statics };
}

test("the drawer's Open in a new tab: the phone's id in the fragment, which android.html's first script puts in OPEN_KEY before any other script, then loads the address without it", () => {
	assert.equal(openHref("/v11/", "16", A), `/v11/?android=16#open=${A}`);
	// A copied number, phone or opened phone goes; the opened phone is OPEN_KEY; this load stops and the same address
	// loads again without the fragment (the hop, as #get='s), so the load's URL in the browser's records has no id.
	const session = new Map([[PHONE_N_KEY, "1"], [TAB_PHONE_KEY, B], [OPEN_KEY, B], ["other", "x"]]);
	const a = firstScript(`#open=${A}`, session);
	assert.deepEqual(a.replaced, [[a.state, "", "/v11/?android=16"]], "out of the address bar at once");
	assert.deepEqual([...session].sort(), [["other", "x"], [OPEN_KEY, A]]);
	assert.deepEqual(a.nav, [["stop"], ["replace", "https://wasmdroid.dev/v11/?android=16"]]);
	assert.equal(a.statics.includes(A), false, "RegExp's legacy statics keep no id");
	assert.equal(Object.values(a.ctx).includes(A), false);
	// The load after the hop, and any other fragment: nothing taken, nothing changed.
	for (const hash of ["", "#open=legacy", "#open=xyz", `#open=${A}0`]) {
		const before = new Map([[OPEN_KEY, A], [TAB_PHONE_KEY, B], ["other", "x"]]);
		const b = firstScript(hash, before);
		assert.deepEqual([b.replaced, b.nav], [[], []], hash);
		assert.deepEqual([...before].sort(), [["other", "x"], [OPEN_KEY, A], [TAB_PHONE_KEY, B]].sort(), hash);
	}
	// No session storage: the id leaves the address and the load all the same (the tab picks as it would).
	const c = firstScript(`#open=${A}`, new Map(), true);
	assert.deepEqual(c.replaced, [[c.state, "", "/v11/?android=16"]]);
	assert.deepEqual(c.nav, [["stop"], ["replace", "https://wasmdroid.dev/v11/?android=16"]]);
	assert.equal(c.statics.includes(A), false);
});

test("phoneClaim: a new phone's lock is held until the tab takes it or lets it go, and let go once", async () => {
	const locks = fakeLocks();
	const a = phoneClaim();
	a.keep((await newKey("17", locks, ids(A))).held);
	a.drop();
	a.drop();
	await settle();
	assert.deepEqual(await heldNow(locks), [], "a flow that ends without the phone lets it go");
	const b = phoneClaim();
	b.keep((await newKey("17", locks, ids(B))).held);
	const h = b.take();
	b.drop();
	await settle();
	assert.deepEqual(await heldNow(locks), [`${savedLock("17", B)} exclusive`], "taken: the tab's now, a later drop leaves it");
	h.release();
	assert.throws(() => phoneClaim().take(), /no phone/);
});

test("releaseAfter: the machine's end lets the tab's phone go only once its saves have settled", async () => {
	let exit!: () => void, idle!: () => void;
	const exited = new Promise<void>((r) => { exit = r; });
	const saves = new Promise<void>((r) => { idle = r; });
	let released = 0;
	const done = releaseAfter(exited, () => saves, () => { released++; });
	await settle();
	assert.equal(released, 0);
	exit();
	await settle();
	assert.equal(released, 0, "a save still writes the phone");
	idle();
	await done;
	assert.equal(released, 1);
});

/** A listed phone that an agent opened (its phone.json's mark). */
const agentEntry = (id: string, made: string | null, name: string): PhoneEntry => ({ ...entry(id, made, name), info: { name, setup: null, by: "agent" } });
const refusedWith = (code: string) => (e: unknown) => e instanceof AgentError && e.code === code;

test("claimAgentPhone: a person's phone of that name is name_taken; an agent phone continues; fresh with a taken name is name_taken", async () => {
	const locks = fakeLocks();
	const mine = entry(A, "2026-12-10T08:00:00Z", "shopping"), its = agentEntry(B, "2026-12-11T08:00:00Z", "groceries");
	const list = async () => [mine, its];
	const claim = (name: string | null, fresh = false, rand = ids(C)) => claimAgentPhone({ v: "17", locks, list, fits: all, name, fresh, n: 2, rand });
	// Names are the same in any case and around spaces, as v11's rule keeps them apart.
	await assert.rejects(claim("Shopping "), refusedWith("name_taken"));
	await assert.rejects(claim("shopping", true), refusedWith("name_taken"));
	await assert.rejects(claim("GROCERIES", true), refusedWith("name_taken"), "fresh: also an agent phone's name");
	assert.deepEqual(await heldNow(locks), [], "a refusal holds nothing");
	const got = await claim("groceries");
	assert.deepEqual([got.kind, got.key, got.name, got.entry], ["continue", { v: "17", id: B }, "groceries", its]);
	assert.deepEqual(await heldNow(locks), [`${agentLock(2)} shared`, `${savedLock("17", B)} exclusive`].sort(), "its phone's lock and the agent tab's");
	got.held.release();
	got.agent.release();
	await settle();
	// An agent phone that this page cannot run, or cannot read, is not continued, and its name stays taken.
	await assert.rejects(claimAgentPhone({ v: "17", locks, list, fits: (e) => e.key.id !== B, name: "groceries", fresh: false, n: 2 }), refusedWith("name_taken"));
	await assert.rejects(claimAgentPhone({ v: "17", locks, list: async () => [agentEntry(B, null, "groceries")], fits: all, name: "groceries", fresh: false, n: 2 }), refusedWith("name_taken"));
	// A name no phone has: a new phone of that name, fresh or not; no name: a made-up one apart from the others.
	for (const fresh of [false, true]) {
		const n = await claim("work", fresh);
		assert.deepEqual([n.kind, n.key, n.name, n.entry], ["new", { v: "17", id: C }, "work", undefined], String(fresh));
		n.held.release();
		n.agent.release();
		await settle();
	}
	const made = await claim(null, false, ids(C));
	assert.equal(made.kind, "new");
	assert.match(made.name, /^[a-z]+-[a-z]+-\d\d$/);
	assert.ok(!["shopping", "groceries"].includes(made.name));
	made.held.release();
	made.agent.release();
	await settle();
	assert.deepEqual(await heldNow(locks), []);
});

test("claimAgentPhone: an agent phone another tab runs is phone_busy; no free number is browser_full", async () => {
	const locks = fakeLocks();
	const list = async () => [agentEntry(B, "2026-12-11T08:00:00Z", "groceries")];
	const other = await hold(locks, savedLock("17", B));
	await assert.rejects(claimAgentPhone({ v: "17", locks, list, fits: all, name: "groceries", fresh: false, n: 1 }), refusedWith("phone_busy"));
	assert.deepEqual(await heldNow(locks), [`${savedLock("17", B)} exclusive`], "nothing more held");
	other();
	await settle();
	// The tab got no phone number: every number runs a phone in this browser.
	await assert.rejects(claimAgentPhone({ v: "17", locks, list, fits: all, name: null, fresh: false, n: null }), refusedWith("browser_full"));
	assert.deepEqual(await heldNow(locks), []);
});

test("claimAgentPhone: a fifth agent phone in the browser is browser_full", async () => {
	const locks = fakeLocks();
	const list = async () => [];
	assert.equal(AGENT_TABS_MAX, 4);
	assert.equal(agentLock(3), "wasmdroid.agent:3");
	// Four agent tabs and a person's tab with their numbers.
	const tabs = await Promise.all([0, 1, 2, 4].map((n) => hold(locks, agentLock(n), "shared")));
	const person = await hold(locks, `wasmdroid.phone:5`);
	await assert.rejects(claimAgentPhone({ v: "17", locks, list, fits: all, name: null, fresh: false, n: 6, rand: ids(A) }), refusedWith("browser_full"));
	assert.ok(!(await heldNow(locks)).some((l) => l.startsWith(agentLock(6))));
	tabs[3]!();
	await settle();
	const got = await claimAgentPhone({ v: "17", locks, list, fits: all, name: null, fresh: false, n: 6, rand: ids(A) });
	assert.equal(got.kind, "new");
	assert.ok((await heldNow(locks)).includes(`${agentLock(6)} shared`), "the tab holds its own beside its number");
	got.held.release();
	got.agent.release();
	for (const r of [...tabs.slice(0, 3), person]) r();
	await settle();
	assert.deepEqual(await heldNow(locks), []);
});

test("claimAgentPhone: two tabs that check at once with three agent tabs held: exactly one gets its lock", async () => {
	const locks = fakeLocks();
	const list = async () => [];
	const tabs = await Promise.all([0, 1, 2].map((n) => hold(locks, agentLock(n), "shared")));
	const both = await Promise.allSettled([3, 4].map((n) => claimAgentPhone({ v: "17", locks, list, fits: all, name: null, fresh: false, n, rand: ids(n === 3 ? A : B) })));
	const got = both.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []));
	assert.equal(got.length, 1, "one of them, never five agent tabs");
	assert.ok(both.some((r) => r.status === "rejected" && refusedWith("browser_full")(r.reason)));
	const agents = (await heldNow(locks)).filter((l) => l.startsWith("wasmdroid.agent:"));
	assert.equal(agents.length, AGENT_TABS_MAX, "the refused tab let its own go");
	for (const g of got) {
		g.held.release();
		g.agent.release();
	}
	for (const r of tabs) r();
	await settle();
	assert.deepEqual(await heldNow(locks), []);
});

test("claimAgentPhone: a lock query that fails after the tab took its agent lock lets that lock go", async () => {
	const locks = fakeLocks();
	const failing = { ...locks, query: async () => { throw new Error("made-up query failure"); } } as unknown as LockManager;
	await assert.rejects(claimAgentPhone({ v: "17", locks: failing, list: async () => [], fits: all, name: null, fresh: false, n: 2, rand: ids(A) }), /made-up query failure/);
	await settle();
	assert.deepEqual(await heldNow(locks), [], "neither its agent lock nor the count's stays held");
	// It counts toward four no more: four other agent tabs still fit beside the next claim's three.
	const tabs = await Promise.all([0, 1, 4].map((n) => hold(locks, agentLock(n), "shared")));
	const got = await claimAgentPhone({ v: "17", locks, list: async () => [], fits: all, name: null, fresh: false, n: 2, rand: ids(A) });
	got.held.release();
	got.agent.release();
	for (const r of tabs) r();
	await settle();
	assert.deepEqual(await heldNow(locks), []);
});
