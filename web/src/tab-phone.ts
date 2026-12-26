// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// Which phone a tab runs: the phone the drawer opened (OPEN_KEY), if no tab runs it; else the newest saved phone of the
// tab's version that this page runs (build and memory) and no tab runs; else, with a free phone of another build
// (pre-v11 or not), the newest one's update card; else a new phone. The pre-v11 phone is never run here. claimPhone
// takes the pick's lock, so two tabs that start at once never run one phone: the one refused picks again; the landing
// drawer's Start this one takes its phone's lock the same way (claimOpened), never another's. New phone in a new tab's
// address (newTabHref) asks that tab for a new phone (takeNewTab); the drawer's Open in a new tab's (openHref) names the
// phone in its fragment (android.html's first script takes it). A tab an AI agent's relay opened takes its phone by the
// agent's rules (claimAgentPhone): only an agent phone of the name continues, and a browser runs at most four.

import { AgentError } from "./agent-error.ts";
import type { AndroidVersion } from "./android-versions.ts";
import { PHONE_N_KEY, heldNames, holdLock, tryLock, type Held } from "./phone-locks.ts";
import { madeUpName, sameName } from "./phone-names.ts";
import { isSaved } from "./saved-phone.ts";
import { LEGACY, newPhoneId, phoneLock, type PhoneEntry, type PhoneKey } from "./saved-phones.ts";
import { RES_ORDER, type Res, type Variant } from "./wasmdroid-visit.ts";

/** sessionStorage: the phone id the drawer opened. */
export const OPEN_KEY = "wasmdroid.open";
/** sessionStorage: the saved phone this tab runs, which its reload continues first when the drawer opened none. */
export const TAB_PHONE_KEY = "wasmdroid.tab-phone";

export type TabPick = { kind: "continue"; entry: PhoneEntry } | { kind: "other-build"; entry: PhoneEntry } | { kind: "new" };

/** When a listed phone was saved (ms); -Infinity for one this page cannot read. */
const madeOf = (e: PhoneEntry): number => (isSaved(e.saved) ? Date.parse(e.saved.manifest.made) || -Infinity : -Infinity);

/** The newest of `phones` (madeOf), undefined for none. */
const newestOf = (phones: readonly PhoneEntry[]): PhoneEntry | undefined =>
	phones.reduce<PhoneEntry | undefined>((a, e) => (a && madeOf(a) >= madeOf(e) ? a : e), undefined);

/** The tab's pick. `fits`: this page runs the phone (build, kind and memory); `sameBuild`: its build is this page's. */
export function pickPhone(o: {
	phones: readonly PhoneEntry[]; runs: (k: PhoneKey) => boolean; fits: (e: PhoneEntry) => boolean; sameBuild: (e: PhoneEntry) => boolean; open: string | null;
}): TabPick {
	const free = (e: PhoneEntry) => isSaved(e.saved) && !o.runs(e.key);
	const runsHere = (e: PhoneEntry) => e.key.id !== LEGACY && free(e) && o.fits(e);
	const opened = o.open === null ? undefined : o.phones.find((e) => e.key.id === o.open && runsHere(e));
	const entry = opened ?? newestOf(o.phones.filter(runsHere));
	if (entry) return { kind: "continue", entry };
	// The newest free phone of another build (pre-v11: any this page cannot run), for its update or gone card; one of
	// this page's build that does not fit (its kind or memory) gets none.
	const old = newestOf(o.phones.filter((e) => free(e) && !o.fits(e) && (e.key.id === LEGACY || !o.sameBuild(e))));
	return old ? { kind: "other-build", entry: old } : { kind: "new" };
}

/** A new phone of version `v`: an id no listed phone has (`taken`), and its lock. */
export async function newKey(v: AndroidVersion, locks: LockManager, rand?: Parameters<typeof newPhoneId>[0], taken: readonly string[] = []): Promise<{ key: PhoneKey; held: Held }> {
	for (;;) {
		const key = { v, id: newPhoneId(rand) };
		if (taken.includes(key.id)) continue;
		const held = await tryLock(locks, phoneLock(key));
		if (held) return { key, held };
	}
}

/** Saved phone `open` of `phones` when this page runs it (`fits`; never the pre-v11 one). */
const openedOf = (phones: readonly PhoneEntry[], open: string, fits: (e: PhoneEntry) => boolean): PhoneEntry | undefined =>
	phones.find((e) => e.key.id === open && e.key.id !== LEGACY && isSaved(e.saved) && fits(e));

/**
 * Saved phone `open` of `phones` with its lock, when this page runs it (`fits`, not pre-v11) and its lock comes within
 * `tries` asks, `pauseMs` apart; else null, and no other phone's lock is taken. The landing drawer's Start this one, and
 * claimPhone's opened phone.
 */
export async function claimOpened(o: {
	locks: LockManager; phones: readonly PhoneEntry[]; fits: (e: PhoneEntry) => boolean; open: string; tries?: number; pauseMs?: number;
}): Promise<{ entry: PhoneEntry; held: Held } | null> {
	const { tries = 5, pauseMs = 250 } = o;
	const opened = openedOf(o.phones, o.open, o.fits);
	for (let i = 1; opened; i++) {
		const held = await tryLock(o.locks, phoneLock(opened.key));
		if (held) return { entry: opened, held };
		if (i >= tries) break;
		await new Promise((r) => setTimeout(r, pauseMs));
	}
	return null;
}

/**
 * The tab's phone (pickPhone, the phones that run from heldNames) and its lock: the pick's, taken with tryLock (one
 * another tab took meanwhile is picked again without it), or for "new" and "other-build" a new id's. The opened phone
 * (`open`: a reload's own, which the page before may still hold) is asked `tries` times, `pauseMs` apart, as the
 * number is (claimOpened). `start`: a new phone at once (Next "start"). `phones`: the version's phones as listed.
 */
export async function claimPhone(o: {
	v: AndroidVersion; locks: LockManager; list: () => Promise<PhoneEntry[]>; fits: (e: PhoneEntry) => boolean; sameBuild: (e: PhoneEntry) => boolean; open: string | null; start?: boolean;
	rand?: Parameters<typeof newPhoneId>[0]; tries?: number; pauseMs?: number;
}): Promise<{ pick: TabPick; key: PhoneKey; held: Held; phones: PhoneEntry[] }> {
	const running = new Set(await heldNames(o.locks));
	const phones = await o.list();
	if (!o.start && o.open !== null) {
		const got = await claimOpened({ locks: o.locks, phones, fits: o.fits, open: o.open, tries: o.tries, pauseMs: o.pauseMs });
		if (got) return { pick: { kind: "continue", entry: got.entry }, key: got.entry.key, held: got.held, phones };
		// Another tab runs it: the newest free phone instead.
		const was = openedOf(phones, o.open, o.fits);
		if (was) running.add(phoneLock(was.key));
	}
	for (;;) {
		const pick: TabPick = o.start ? { kind: "new" } : pickPhone({ phones, runs: (k) => running.has(phoneLock(k)), fits: o.fits, sameBuild: o.sameBuild, open: o.open });
		if (pick.kind !== "continue") return { pick, ...await newKey(o.v, o.locks, o.rand, phones.map((e) => e.key.id)), phones };
		const held = await tryLock(o.locks, phoneLock(pick.entry.key));
		if (held) return { pick, key: pick.entry.key, held, phones };
		running.add(phoneLock(pick.entry.key));
	}
}

/** The most tabs an AI agent's relay may run in one browser profile; each holds agentLock(n) beside its number n. */
export const AGENT_TABS_MAX = 4;
export const agentLock = (n: number) => `wasmdroid.agent:${n}`;
/** One agent tab at a time takes and counts: two at once could otherwise both pass, or both refuse. */
const AGENT_COUNT_LOCK = "wasmdroid.agent-count";

/** agentLock(n), taken first and then counted with every other held one; null (and let go) above AGENT_TABS_MAX. */
async function agentSlot(locks: LockManager, n: number): Promise<Held | null> {
	const count = await holdLock(locks, AGENT_COUNT_LOCK);
	try {
		const agent = await holdLock(locks, agentLock(n), "shared");
		let fits = false;
		try {
			fits = new Set((await heldNames(locks)).filter((x) => x.startsWith("wasmdroid.agent:"))).size <= AGENT_TABS_MAX;
		} finally {
			if (!fits) agent.release();
		}
		return fits ? agent : null;
	} finally {
		count.release();
	}
}

const AGENT_TEXT = {
	browser_full: "this browser runs as many phones as it can: close one of your phones first",
	name_taken: "that name is a phone of the person's, or taken: choose another name",
	phone_busy: "that phone runs in another tab: wait, or choose another name",
} as const;

/** An agent tab's phone: the agent phone of `name` (by "agent") with its lock, else a new one; it holds agentLock(n). */
// A person's phone of the name, a taken name when `fresh` or one this page cannot run: name_taken; another tab's: phone_busy.
export async function claimAgentPhone(o: {
	v: AndroidVersion; locks: LockManager; list: () => Promise<PhoneEntry[]>; fits: (e: PhoneEntry) => boolean; name: string | null; fresh: boolean; n: number | null;
	rand?: Parameters<typeof newPhoneId>[0];
}): Promise<{ kind: "continue" | "new"; key: PhoneKey; held: Held; name: string; entry?: PhoneEntry; agent: Held; phones: PhoneEntry[] }> {
	const refuse = (code: keyof typeof AGENT_TEXT) => new AgentError(code, AGENT_TEXT[code]);
	if (o.n === null) throw refuse("browser_full");
	const agent = await agentSlot(o.locks, o.n);
	if (!agent) throw refuse("browser_full");
	try {
		const phones = await o.list();
		const same = o.name === null ? undefined : phones.find((e) => sameName(e.info.name, o.name!));
		if (same) {
			if (o.fresh || same.info.by !== "agent" || same.key.id === LEGACY || !isSaved(same.saved) || !o.fits(same)) throw refuse("name_taken");
			const held = await tryLock(o.locks, phoneLock(same.key));
			if (!held) throw refuse("phone_busy");
			return { kind: "continue", key: same.key, held, name: same.info.name, entry: same, agent, phones };
		}
		const name = o.name ?? madeUpName(phones.map((e) => e.info.name));
		return { kind: "new", ...(await newKey(o.v, o.locks, o.rand, phones.map((e) => e.key.id))), name, agent, phones };
	} catch (e) {
		agent.release();
		throw e;
	}
}

/** New phone in a new tab's address: version `v` of page `path`, asking for a new phone (takeNewTab) of the screen size and kind `o` names, keeping a local memory choice. */
export const newTabHref = (path: string, v: AndroidVersion, o: { res?: Res; variant?: Variant; memoryMiB?: number | null } = {}): string =>
	`${path}?android=${v}&new=1${o.res ? `&screen=${o.res}` : ""}${o.variant === "lite" ? "&lite=1" : ""}${o.memoryMiB ? `&memory=${o.memoryMiB}` : ""}`;

/** A new tab's ask: its screen size (null: none the site runs, or none named) and its kind. */
export type NewTab = { res: Res | null; variant: Variant };

/**
 * Whether this load's address asks for a new phone (newTabHref's new=1, with its screen= and lite=): read once, new and
 * screen taken out of the address bar (lite=1 stays, so a reload runs the same kind), and any copy of another tab's
 * number, phone or opened phone dropped from sessionStorage; null when it does not.
 */
export function takeNewTab(g: {
	location: { href: string }; history: { state: unknown; replaceState(state: unknown, unused: string, url: string): void };
	sessionStorage: Pick<Storage, "removeItem">;
}): NewTab | null {
	const url = new URL(g.location.href), q = url.searchParams;
	if (q.get("new") !== "1") return null;
	const screen = q.get("screen");
	const asked: NewTab = { res: RES_ORDER.find((r) => r === screen) ?? null, variant: q.get("lite") === "1" ? "lite" : "full" };
	for (const k of ["new", "screen"]) q.delete(k);
	g.history.replaceState(g.history.state, "", url.pathname + url.search + url.hash);
	try {
		for (const k of [PHONE_N_KEY, TAB_PHONE_KEY, OPEN_KEY]) g.sessionStorage.removeItem(k);
	} catch { /* no session storage: nothing was copied */ }
	return asked;
}

/**
 * The drawer's Open in a new tab: version `v` of page `path`, the phone's id in the fragment (which never reaches a
 * server), which android.html's first script puts in OPEN_KEY before the new tab's other scripts run.
 */
export const openHref = (path: string, v: AndroidVersion, id: string): string => `${path}?android=${v}#open=${id}`;

/** A new phone's lock (a loaded or received phone's), from its claim until the tab takes it or the flow lets it go. */
export function phoneClaim(): { keep(h: Held): void; take(): Held; drop(): void } {
	let held: Held | null = null;
	return {
		keep: (h) => { held = h; },
		take() {
			if (!held) throw new Error("no phone was claimed");
			const h = held;
			held = null;
			return h;
		},
		drop() {
			held?.release();
			held = null;
		},
	};
}

/** At the machine's end (`exited`), `release` once every saved-phone task has settled (`idle`). */
export async function releaseAfter(exited: Promise<unknown>, idle: () => Promise<void>, release: () => void): Promise<void> {
	await exited;
	await idle();
	release();
}
