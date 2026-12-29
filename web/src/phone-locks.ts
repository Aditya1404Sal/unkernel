// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The Web Locks that let several tabs each run a phone: a tab's phone number (the lowest free wasmdroid.phone:<n>, held
// for the page's life), the version's stored files (wasmdroid.store:<v>: shared by every tab that runs a phone of it,
// exclusive for a prune or removal, and only while /v10/'s one-tab lock lockOf(v) is free too), each saved phone's lock
// and the CPUs and memory a running phone uses. The browser frees them all when a tab closes or crashes.

import { ADB_PHONES } from "./adb-wire.ts";
import { ANDROID_VERSIONS, lockOf, type AndroidVersion } from "./android-versions.ts";

/** Phone numbers 0..7, all versions together: the relay's phones are the same rule. */
export const PHONES_MAX = ADB_PHONES;
/** sessionStorage: the tab's last number, asked first again by its reload. */
export const PHONE_N_KEY = "wasmdroid.phone-n";
export const LAN_CHANNEL = "wasmdroid.lan", PHONES_CHANNEL = "wasmdroid.phones";
/**
 * What a tab tells the others on PHONES_CHANNEL after a save, a rename or a delete of saved phone `id`; "rename", a tab
 * asking the tab that runs `id` to rename it (that tab answers "renaming" at once, writes it under its own lock, then
 * says "renamed"); and "runs", that a tab took or let go a phone's lock (its version and id only).
 */
export type PhonesMessage =
	| { kind: "saved" | "renamed" | "deleted"; v: AndroidVersion; id: string; name?: string }
	| { kind: "rename" | "renaming"; v: AndroidVersion; id: string; name: string }
	| { kind: "runs"; v: AndroidVersion; id: string };

const MESSAGE_KINDS: readonly string[] = ["saved", "renamed", "deleted", "rename", "renaming", "runs"];
/** `x` as a PhonesMessage, else null (another page's or a malformed message). */
export function phonesMessage(x: unknown): PhonesMessage | null {
	if (typeof x !== "object" || x === null) return null;
	const m = x as Record<string, unknown>;
	if (!MESSAGE_KINDS.includes(m.kind as string) || !ANDROID_VERSIONS.includes(m.v as AndroidVersion) || typeof m.id !== "string") return null;
	if (m.kind === "runs") return m.name === undefined ? (m as PhonesMessage) : null;
	if (m.name !== undefined && typeof m.name !== "string") return null;
	if ((m.kind === "rename" || m.kind === "renaming") && typeof m.name !== "string") return null;
	return m as PhonesMessage;
}

export const phoneNumberLock = (n: number) => `wasmdroid.phone:${n}`;
export const storeLock = (v: AndroidVersion) => `wasmdroid.store:${v}`;
export const savedLock = (v: AndroidVersion, id: string) => `wasmdroid.saved:${v}:${id}`;
export const cpuLock = (n: number, cpus: number) => `wasmdroid.cpus:${n}:${cpus}`;
/** Phone n's memory in MiB, held beside its cpuLock; a name of its own, so /v11/'s count of cpuLock names stays as it is. */
export const memLock = (n: number, mib: number) => `wasmdroid.mem:${n}:${mib}`;
/** Phone n's address on the tabs' LAN; phone 0 keeps every phone's 10.0.2.15. */
export const lanAddress = (n: number) => `10.0.2.${15 + n}`;
/** The numbers of the phones whose machine runs in this browser (a tab holds its cpuLock), each once, in order. */
export function runningPhones(held: readonly string[]): number[] {
	const ns = held.flatMap((name) => /^wasmdroid\.cpus:(\d+):\d+$/.exec(name)?.[1] ?? []).map(Number);
	return [...new Set(ns)].sort((a, b) => a - b);
}
/**
 * The phones on the tabs' LAN, by address: the other tabs' running ones, and this tab's `phone` while it is on the LAN;
 * `phone` null while the tab holds no number yet, when every running one is another tab's.
 */
export function lanPhones(phone: number | null, onLan: boolean, running: readonly number[]): { address: string; here: boolean }[] {
	// This tab holds its own phone's lock too: that one is never another tab's.
	const ns = [...new Set([...running.filter((n) => n !== phone), ...(onLan && phone !== null ? [phone] : [])])].sort((a, b) => a - b);
	return ns.map((n) => ({ address: lanAddress(n), here: n === phone }));
}

export interface Held { release(): void }

/** Asks for `name`; resolves once the browser answers: a Held while granted, null where ifAvailable found it taken. */
function ask(locks: Pick<LockManager, "request">, name: string, o: LockOptions): Promise<Held | null> {
	return new Promise((resolve, reject) => {
		locks.request(name, o, (l) => {
			if (!l) return resolve(null);
			return new Promise<void>((done) => resolve({ release: () => done() }));
		}).catch(reject);
	});
}

/** Waits for lock `name` (exclusive by default); it is held until release(). */
export async function holdLock(locks: LockManager, name: string, mode: LockMode = "exclusive"): Promise<Held> {
	return (await ask(locks, name, { mode }))!;
}

/** Phone n's machine: its cpuLock and its memLock, held together until release(). */
export async function holdMachine(locks: LockManager, n: number, cpus: number, mib: number): Promise<Held> {
	const c = await holdLock(locks, cpuLock(n, cpus));
	const m = await holdLock(locks, memLock(n, mib));
	return {
		release() {
			m.release();
			c.release();
		},
	};
}

/** Lock `name`, exclusive, if no tab holds it or waits for it; else null. */
export function tryLock(locks: LockManager, name: string): Promise<Held | null> {
	return ask(locks, name, { ifAvailable: true });
}

/**
 * The tab's phone number: its last one first (a reload: `tries` asks, `pauseMs` apart, as the old document's lock may
 * not be gone yet), else the lowest free; null when all PHONES_MAX are held.
 */
export async function takePhoneNumber(o: { locks: LockManager; last: number | null; tries?: number; pauseMs?: number }): Promise<(Held & { n: number }) | null> {
	const { last, tries = 5, pauseMs = 250 } = o;
	if (last !== null && Number.isInteger(last) && last >= 0 && last < PHONES_MAX) {
		for (let i = 1; ; i++) {
			const h = await tryLock(o.locks, phoneNumberLock(last));
			if (h) return { ...h, n: last };
			if (i >= tries) break;
			await new Promise((r) => setTimeout(r, pauseMs));
		}
	}
	for (let n = 0; n < PHONES_MAX; n++) {
		const h = await tryLock(o.locks, phoneNumberLock(n));
		if (h) return { ...h, n };
	}
	return null;
}

/**
 * Runs `f` while each of `names` is free, taking them exclusively with ifAvailable, nested in order; "held" (and f not
 * run) where another tab holds or waits for one. All go when f ends. Without Web Locks, f at once.
 */
export async function whileFree<T>(locks: Pick<LockManager, "request"> | undefined, names: readonly string[], f: () => Promise<T>): Promise<T | "held"> {
	if (!locks) return f();
	const step = (i: number): Promise<T | "held"> => {
		const name = names[i];
		if (name === undefined) return f();
		return locks.request(name, { ifAvailable: true }, (l) => (l ? step(i + 1) : "held"));
	};
	return step(0);
}

/** The names of the locks held in this browser profile, one per hold (query()'s held list). */
export async function heldNames(locks: LockManager): Promise<string[]> {
	return ((await locks.query()).held ?? []).flatMap((l) => (l.name === undefined ? [] : [l.name]));
}

/**
 * Holds version `v`'s store shared for a running phone. The visit's one prune runs first where no tab runs v (the store
 * lock and lockOf free); its shared hold is asked inside, so it is granted right after. A skipped prune waits only for
 * a running prune or download of v. A failed prune rejects, and nothing stays held.
 */
export async function holdStore(o: { locks: LockManager; v: AndroidVersion; prune: () => Promise<void> }): Promise<Held & { pruned: boolean }> {
	const store = storeLock(o.v);
	const asked: { shared?: Promise<Held> } = {};
	try {
		const ran = await whileFree(o.locks, [store, lockOf(o.v)], async () => {
			asked.shared = holdLock(o.locks, store, "shared");
			await o.prune();
		});
		const held = await (asked.shared ?? holdLock(o.locks, store, "shared"));
		return { release: held.release, pruned: ran !== "held" };
	} catch (e) {
		void asked.shared?.then((h) => h.release());
		throw e;
	}
}
