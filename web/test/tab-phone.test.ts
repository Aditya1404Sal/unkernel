// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// Which phone a tab runs (src/tab-phone.ts): the drawer's phone, else the newest saved phone of the version that this
// page runs and no tab runs, else the pre-v11 phone of another build's update card, else a new phone; and the claim of
// its lock, so two tabs that start at once never run one phone (a reload's own phone asked again a few times). A new
// tab's address that asks for a new phone (newTabHref, takeNewTab), a new phone's lock until the tab takes it
// (phoneClaim), the drawer's Open in a new tab (openHref: the phone's id in the fragment, which never reaches a server;
// takeOpen), and the tab's phone let go at the machine's end once its saves settled (releaseAfter).
//
//   node --test web/test/tab-phone.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { lockOf } from "../src/android-versions.ts";
import { PHONE_N_KEY, savedLock } from "../src/phone-locks.ts";
import { LEGACY, phoneLock, type PhoneEntry, type PhoneKey } from "../src/saved-phones.ts";
import { OPEN_KEY, TAB_PHONE_KEY, claimPhone, newKey, newTabHref, openHref, phoneClaim, pickPhone, releaseAfter, takeNewTab, takeOpen, type TabPick } from "../src/tab-phone.ts";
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
	assert.equal(idOf(pickPhone({ phones: [OLD, NEW, MID], runs: nobody, fits: all, open: null })), `continue ${B}`);
	// The newest runs in another tab: the next newest.
	const runs = (k: PhoneKey) => k.id === B;
	assert.equal(idOf(pickPhone({ phones: [NEW, MID, OLD], runs, fits: all, open: null })), `continue ${C}`);
	// A phone this page cannot read is never continued.
	assert.equal(idOf(pickPhone({ phones: [entry(B, null), OLD], runs: nobody, fits: all, open: null })), `continue ${A}`);
});

test("pickPhone: the drawer's phone (OPEN_KEY) first when no tab runs it", () => {
	assert.equal(idOf(pickPhone({ phones: [NEW, MID, OLD], runs: nobody, fits: all, open: A })), `continue ${A}`);
	// Another tab runs it: the newest free one, as without it.
	assert.equal(idOf(pickPhone({ phones: [NEW, MID, OLD], runs: (k) => k.id === A, fits: all, open: A })), `continue ${B}`);
	// An id no listed phone has.
	assert.equal(idOf(pickPhone({ phones: [NEW, OLD], runs: nobody, fits: all, open: C })), `continue ${B}`);
});

test("pickPhone: every phone runs elsewhere, or none is saved: a new phone", () => {
	assert.equal(idOf(pickPhone({ phones: [NEW, MID, OLD], runs: all, fits: all, open: A })), "new");
	assert.equal(idOf(pickPhone({ phones: [], runs: nobody, fits: all, open: null })), "new");
	assert.equal(idOf(pickPhone({ phones: [entry(A, null)], runs: nobody, fits: all, open: null })), "new");
});

test("pickPhone: only the pre-v11 phone of another build: other-build", () => {
	const legacy = entry(LEGACY, "2026-12-01T08:00:00Z");
	const otherBuild = (e: PhoneEntry) => e.key.id !== LEGACY;
	assert.equal(idOf(pickPhone({ phones: [legacy], runs: nobody, fits: otherBuild, open: null })), `other-build ${LEGACY}`);
	// A phone of this page's build comes first.
	assert.equal(idOf(pickPhone({ phones: [legacy, OLD], runs: nobody, fits: otherBuild, open: null })), `continue ${A}`);
	// The pre-v11 phone is never run here, even of this page's build; one a /v10/ tab runs gets no card.
	assert.equal(idOf(pickPhone({ phones: [legacy], runs: nobody, fits: all, open: LEGACY })), "new");
	assert.equal(idOf(pickPhone({ phones: [legacy], runs: (k) => k.id === LEGACY, fits: otherBuild, open: null })), "new");
});

test("pickPhone: a phone that does not fit (another build or memory) is never continued", () => {
	const fits = (e: PhoneEntry) => e.key.id !== B;
	assert.equal(idOf(pickPhone({ phones: [NEW, OLD], runs: nobody, fits, open: B })), `continue ${A}`);
	assert.equal(idOf(pickPhone({ phones: [NEW], runs: nobody, fits, open: null })), "new");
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
		claimPhone({ v: "17", locks, list, fits: all, open: null, rand: ids(B) }),
		claimPhone({ v: "17", locks, list, fits: all, open: null, rand: ids(C) }),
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
	const r = await claimPhone({ v: "17", locks, list: async () => [], fits: all, open: null, rand: ids(B, C) });
	assert.equal(r.pick.kind, "new");
	assert.deepEqual(r.key, { v: "17", id: C });
	assert.deepEqual(await heldNow(locks), [`${savedLock("17", B)} exclusive`, `${savedLock("17", C)} exclusive`].sort());
	// A tab started for a new phone (Next "start") claims one at once, the saved one stays free.
	const s = await claimPhone({ v: "17", locks, list: async () => [OLD], fits: all, open: A, start: true, rand: ids(A, "0000000000000a11") });
	assert.equal(s.pick.kind, "new");
	assert.notEqual(s.key.id, A, "a new id is never a listed phone's");
	assert.ok(!(await heldNow(locks)).includes(`${savedLock("17", A)} exclusive`));
	// The pre-v11 phone of another build: the update card, and the tab's own new phone; lockOf stays free for /v10/.
	const legacy = entry(LEGACY, "2026-12-01T08:00:00Z");
	const o = await claimPhone({ v: "17", locks, list: async () => [legacy], fits: () => false, open: null });
	assert.equal(o.pick.kind, "other-build");
	assert.match(o.key.id, /^[0-9a-f]{16}$/);
	assert.ok((await heldNow(locks)).includes(`${phoneLock(o.key)} exclusive`));
	assert.ok(!(await heldNow(locks)).some((l) => l.startsWith(lockOf("17"))));
	for (const h of [r.held, s.held, o.held]) h.release();
	other();
});

test("claimPhone: the opened phone the page before still holds (a reload) is asked again a few times, then continued", async () => {
	const locks = fakeLocks();
	const before = await hold(locks, savedLock("17", A));
	setTimeout(before, 30);
	const r = await claimPhone({ v: "17", locks, list: async () => [OLD, NEW], fits: all, open: A, pauseMs: 20 });
	assert.equal(idOf(r.pick), `continue ${A}`);
	r.held.release();
	await settle();
	// Another tab runs it all along: after the tries, the newest free phone.
	const other = await hold(locks, savedLock("17", A));
	const t0 = Date.now();
	const s = await claimPhone({ v: "17", locks, list: async () => [OLD, NEW], fits: all, open: A, tries: 3, pauseMs: 10 });
	assert.equal(idOf(s.pick), `continue ${B}`);
	assert.ok(Date.now() - t0 >= 20, "two pauses");
	// No opened phone: no pause, even when the only phone runs elsewhere.
	const t1 = Date.now();
	const u = await claimPhone({ v: "17", locks, list: async () => [OLD], fits: all, open: null, tries: 3, pauseMs: 1000, rand: ids(C) });
	assert.equal(idOf(u.pick), "new");
	assert.ok(Date.now() - t1 < 500);
	for (const h of [s.held, u.held]) h.release();
	other();
});

/** A Storage over map `m`. */
const storageOf = (m: Map<string, string>) => ({ getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) });

test("New phone in a new tab: the address asks for a new phone, read once and taken out of the address bar with any copy of this tab's keys", () => {
	assert.equal(newTabHref("/v11/", "16"), "/v11/?android=16&new=1");
	const session = new Map([[PHONE_N_KEY, "1"], [TAB_PHONE_KEY, A], [OPEN_KEY, B], ["other", "x"]]);
	const replaced: Array<[unknown, string]> = [];
	const history = { state: { s: 1 }, replaceState: (state: unknown, _t: string, url: string) => void replaced.push([state, url]) };
	const g = (href: string) => ({ location: { href }, history, sessionStorage: storageOf(session) });
	assert.equal(takeNewTab(g("https://wasmdroid.dev/v11/?android=16&new=1#x")), true);
	assert.deepEqual(replaced, [[{ s: 1 }, "/v11/?android=16#x"]]);
	assert.deepEqual([...session], [["other", "x"]], "a copied number, phone or open phone goes");
	// A plain load, or another value: nothing changes.
	session.set(PHONE_N_KEY, "1");
	assert.equal(takeNewTab(g("https://wasmdroid.dev/v11/?android=16")), false);
	assert.equal(takeNewTab(g("https://wasmdroid.dev/v11/?new=0")), false);
	assert.equal(replaced.length, 1);
	assert.equal(session.get(PHONE_N_KEY), "1");
});

test("the drawer's Open in a new tab: the phone's id in the address's fragment, read once into OPEN_KEY and taken out of the address bar with any copy of this tab's keys", () => {
	assert.equal(openHref("/v11/", "16", A), `/v11/?android=16#open=${A}`);
	const session = new Map([[PHONE_N_KEY, "1"], [TAB_PHONE_KEY, B], [OPEN_KEY, B], ["other", "x"]]);
	const replaced: Array<[unknown, string]> = [];
	const history = { state: { s: 1 }, replaceState: (state: unknown, _t: string, url: string) => void replaced.push([state, url]) };
	const g = (href: string) => ({ location: { href }, history, sessionStorage: storageOf(session) });
	assert.equal(takeOpen(g(`https://wasmdroid.dev/v11/?android=16#open=${A}`)), A);
	assert.deepEqual(replaced, [[{ s: 1 }, "/v11/?android=16"]], "the fragment leaves the address");
	assert.deepEqual([...session].sort(), [["other", "x"], [OPEN_KEY, A]], "a copied number or phone goes; the opened phone is OPEN_KEY");
	// Read once: the address no longer has it; and anything but a phone id is left as it is.
	assert.equal(takeOpen(g("https://wasmdroid.dev/v11/?android=16")), null);
	for (const hash of ["#open=legacy", "#open=xyz", `#open=${A}0`, "#get=AAAAAAAAAAAAAAAAAAAAAA", ""]) assert.equal(takeOpen(g(`https://wasmdroid.dev/v11/${hash}`)), null, hash);
	assert.equal(replaced.length, 1);
	// No session storage: the address still loses the id.
	const refused = { getItem: () => null, setItem: () => { throw new Error("refused"); }, removeItem: () => { throw new Error("refused"); } };
	assert.equal(takeOpen({ location: { href: `https://wasmdroid.dev/?android=17#open=${B}` }, history, sessionStorage: refused }), B);
	assert.deepEqual(replaced.at(-1), [{ s: 1 }, "/?android=17"]);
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
