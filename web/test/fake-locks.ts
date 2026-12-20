// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// A Web Locks LockManager for the tests that grants as Chrome does: one queue per name, in the order asked; an exclusive
// request waits for every earlier request of its name, a shared one only for earlier exclusive ones; ifAvailable gives
// null where the request would wait; query() lists the held and the waiting. One manager is one browser profile, shared
// by every tab of a test. Callbacks run on a microtask, never a timer; steal and signal are not modelled.

type Entry = { mode: LockMode; granted: boolean; grant: () => void };

export interface FakeLocks extends LockManager {
	/** Every request in the order asked: `<name> <mode>`, then ` ifAvailable` where given. */
	readonly asked: string[];
}

export function fakeLocks(): FakeLocks {
	const queues = new Map<string, Entry[]>();
	const asked: string[] = [];
	/** Whether a request added now at the end of `q` is granted at once. */
	const free = (q: readonly Entry[], mode: LockMode) => (mode === "exclusive" ? q.length === 0 : q.every((e) => e.mode === "shared"));
	/** Grants from the front of the queue for as long as each next request may run beside those before it. */
	const process = (q: Entry[]) => {
		for (const [i, e] of q.entries()) {
			if (e.granted) continue;
			if (!free(q.slice(0, i), e.mode)) return;
			e.granted = true;
			e.grant();
		}
	};
	const request = async (name: string, a: LockOptions | LockGrantedCallback<unknown>, b?: LockGrantedCallback<unknown>): Promise<unknown> => {
		const [o, f] = typeof a === "function" ? [{} as LockOptions, a] : [a, b!];
		if (o.steal || o.signal) throw new Error("fake-locks: steal and signal are not modelled");
		const mode = o.mode ?? "exclusive";
		asked.push(`${name} ${mode}${o.ifAvailable ? " ifAvailable" : ""}`);
		const q = queues.get(name) ?? [];
		queues.set(name, q);
		if (o.ifAvailable && !free(q, mode)) {
			await null;
			return f(null);
		}
		const entry: Entry = { mode, granted: false, grant: () => {} };
		const granted = new Promise<void>((r) => (entry.grant = r));
		q.push(entry);
		process(q);
		await granted;
		try {
			return await f({ name, mode } as Lock);
		} finally {
			q.splice(q.indexOf(entry), 1);
			process(q);
		}
	};
	const query = async (): Promise<LockManagerSnapshot> => {
		const held: LockInfo[] = [], pending: LockInfo[] = [];
		for (const [name, q] of queues) for (const e of q) (e.granted ? held : pending).push({ name, mode: e.mode });
		return { held, pending };
	};
	return { asked, request, query } as unknown as FakeLocks;
}

/** Another tab's lock: resolves once it is granted, to the release that ends it. */
export function hold(locks: LockManager, name: string, mode: LockMode = "exclusive"): Promise<() => void> {
	return new Promise((resolve, reject) => {
		locks.request(name, { mode }, () => new Promise<void>((done) => resolve(done))).catch(reject);
	});
}

/** The held locks as `<name> <mode>`, sorted. */
export async function heldNow(locks: LockManager): Promise<string[]> {
	return ((await locks.query()).held ?? []).map((l) => `${l.name} ${l.mode}`).sort();
}

/** Lets every pending microtask and callback run. */
export const settle = async () => {
	for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r));
};
