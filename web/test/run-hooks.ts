// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// A function component run with no DOM, for what React's server renderer never runs: its effects and its handlers.
// runHooks keeps the component's hooks between renders (state, reducers, refs, memos, ids, the store's snapshot), renders again
// while a state set during a render changed something, then runs the effects whose deps changed, and renders again
// after an effect set state; unmount() runs the cleanups. find() searches the elements a render returned. With effects
// off, stale() says what React's store subscription decides: whether a store read of the last render answers another value now.
import * as React from "react";
import { isValidElement, type ReactElement, type ReactNode } from "react";

const internals = (React as unknown as Record<string, { H: unknown }>).__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE!;
type Deps = readonly unknown[] | undefined;
type Effect = { deps: Deps; cleanup?: (() => void) | void };
const changed = (a: Deps, b: Deps) => !a || !b || a.length !== b.length || a.some((x, i) => !Object.is(x, b[i]));

export interface Hooked {
	/** Renders until nothing changes; the elements of the last render. */
	render(): ReactNode;
	/** The last render's elements. */
	readonly out: ReactNode;
	/** Runs every effect's cleanup. */
	unmount(): void;
	/** A store read (useSyncExternalStore) of the last render answers another value now: React would render it again. */
	stale(): boolean;
}

export function runHooks<P>(component: (props: P) => ReactNode, props: P, opts: { effects?: boolean } = {}): Hooked {
	const slots: unknown[] = [], effectAt = new Set<number>(), reads = new Map<number, { snapshot: () => unknown; value: unknown }>();
	let at = 0, dirty = false, out: ReactNode = null, queued: Array<() => void> = [];
	const effect = (create: () => (() => void) | void, deps?: Deps) => {
		const i = at++;
		effectAt.add(i);
		const prev = slots[i] as Effect | undefined;
		if (prev && !changed(deps, prev.deps)) return;
		queued.push(() => {
			if (typeof prev?.cleanup === "function") prev.cleanup();
			slots[i] = { deps, cleanup: create() } satisfies Effect;
		});
	};
	const memo = <T>(f: () => T, deps: Deps): T => {
		const i = at++;
		const prev = slots[i] as { deps: Deps; value: T } | undefined;
		if (prev && !changed(deps, prev.deps)) return prev.value;
		const value = f();
		slots[i] = { deps, value };
		return value;
	};
	const dispatcher = {
		useState<T>(init: T | (() => T)) {
			const i = at++;
			if (!(i in slots)) slots[i] = typeof init === "function" ? (init as () => T)() : init;
			const set = (v: T | ((x: T) => T)) => {
				const next = typeof v === "function" ? (v as (x: T) => T)(slots[i] as T) : v;
				if (Object.is(next, slots[i])) return;
				slots[i] = next;
				dirty = true;
			};
			return [slots[i], set];
		},
		useReducer<S, A>(reducer: (s: S, a: A) => S, init: S, make?: (x: S) => S) {
			const i = at++;
			if (!(i in slots)) slots[i] = make ? make(init) : init;
			const dispatch = (a: A) => {
				const next = reducer(slots[i] as S, a);
				if (Object.is(next, slots[i])) return;
				slots[i] = next;
				dirty = true;
			};
			return [slots[i], dispatch];
		},
		useRef<T>(init: T) {
			const i = at++;
			if (!(i in slots)) slots[i] = { current: init };
			return slots[i];
		},
		useMemo: memo,
		useCallback: <T>(f: T, deps: Deps) => memo(() => f, deps),
		useId() {
			const i = at++;
			if (!(i in slots)) slots[i] = `:h${i}:`;
			return slots[i];
		},
		useSyncExternalStore<T>(_subscribe: unknown, snapshot: () => T) {
			const value = snapshot();
			reads.set(at++, { snapshot, value });
			return value;
		},
		useContext: (ctx: { _currentValue: unknown }) => ctx._currentValue,
		useEffect: effect,
		useLayoutEffect: effect,
		useInsertionEffect: effect,
	};
	const once = () => {
		for (let n = 0; ; n++) {
			if (n > 25) throw new Error("runHooks: renders without end");
			at = 0;
			dirty = false;
			queued = [];
			const was = internals.H;
			internals.H = dispatcher;
			try {
				out = component(props);
			} finally {
				internals.H = was;
			}
			if (!dirty) break;
		}
		const effects = queued;
		queued = [];
		if (opts.effects !== false) for (const e of effects) e();
	};
	return {
		render() {
			let n = 0;
			do {
				if (n++ > 25) throw new Error("runHooks: effects without end");
				once();
			} while (dirty);
			return out;
		},
		get out() {
			return out;
		},
		unmount() {
			for (const i of effectAt) {
				const e = slots[i] as Effect | undefined;
				if (typeof e?.cleanup === "function") e.cleanup();
			}
		},
		stale: () => [...reads.values()].some((r) => !Object.is(r.snapshot(), r.value)),
	};
}

type El = ReactElement<Record<string, unknown> & { children?: ReactNode }>;
/** The elements under `node` (it too), depth first, that `test` takes; function components' elements are not rendered. */
export function findAll(node: ReactNode, test: (e: El) => boolean): El[] {
	const out: El[] = [];
	const walk = (n: ReactNode) => {
		if (Array.isArray(n)) return n.forEach(walk);
		if (!isValidElement(n)) return;
		const e = n as El;
		if (test(e)) out.push(e);
		walk(e.props.children);
	};
	walk(node);
	return out;
}
/** The one element under `node` that `test` takes. */
export function find(node: ReactNode, test: (e: El) => boolean): El {
	const all = findAll(node, test);
	if (all.length !== 1) throw new Error(`find: ${all.length} elements`);
	return all[0]!;
}
/** The element with id `id`. */
export const byId = (node: ReactNode, id: string) => find(node, (e) => e.props.id === id);
