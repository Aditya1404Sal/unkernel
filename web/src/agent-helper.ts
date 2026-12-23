// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The ui helper's page side: kw-ui (web/android/KwUi.java) started in the phone at the first call, one request a line on
// its stdin and one answer a line on its stdout, in order; stopped 60 s after the last call, or by stop().
import type { KernelHandle } from "../../js/core/instance.ts";
import type { Subprocess } from "../../js/core/tty.ts";
import type { AgentClock } from "./agent-clock.ts";
import { ANDROID_ENV_SH } from "./android-device.ts";

export const UI_PROCESS = "kw-ui";
const UI_DEX = "/data/local/tmp/kw/ui.dex";
/** The helper as root; it needs Android's environment and EXTERNAL_STORAGE, which vm.exec's shell lacks. */
export const UI_START_SH = `${ANDROID_ENV_SH}; export EXTERNAL_STORAGE=/sdcard; CLASSPATH=${UI_DEX} exec app_process / --nice-name=${UI_PROCESS} KwUi`;
/** Exit 0 once no helper runs and accessibility names no UiAutomation client. */
export const UI_GONE_SH = `if pidof ${UI_PROCESS} >/dev/null || dumpsys accessibility | grep -q 'Ui Automation\\['; then echo 'the ui helper is still there' >&2; exit 1; fi`;
const WRITE_SH = `cat > ${UI_DEX} && sha256sum ${UI_DEX}`;

export interface UiApp { package: string; label: string; version: string }
export interface UiHelper {
	/** One JSON line: the tree in the helper's line format. */
	tree(signal: AbortSignal): Promise<string>;
	setText(gen: number, index: number, text: string, signal: AbortSignal): Promise<"set" | "stale" | "refused">;
	/** user: only the apps the launcher lists, else every package. */
	apps(user: boolean, signal: AbortSignal): Promise<UiApp[]>;
	/** Resolves once the process is gone and UI_GONE_SH passes, within 5 s; rejects after that. */
	stop(): Promise<void>;
	readonly running: boolean;
}

/** kw-ui-dex.ts's bytes; the module is imported here, at the first start only. */
export async function kwUiDex(): Promise<Uint8Array> {
	const { KW_UI_B64 } = await import("./kw-ui-dex.ts");
	return Uint8Array.from(atob(KW_UI_B64), (c) => c.charCodeAt(0));
}

const START_MS = 30_000, KILL_MS = 2000, STOP_MS = 5000, GONE_EVERY_MS = 250;
const ended = () => new Error("the ui helper ended");

/** A call's place in the answers' order; an aborted call keeps its place, and its answer goes nowhere. */
interface Wait { resolve(line: string): void; reject(e: unknown): void }
interface Run { p: Subprocess; stdin: WritableStreamDefaultWriter<Uint8Array | string>; waits: Wait[]; ended: boolean; done: Promise<void> }

export function uiHelper(vm: KernelHandle, o: { dex: () => Promise<Uint8Array>; clock: AgentClock; idleMs?: number }): UiHelper {
	const clock = o.clock, idleMs = o.idleMs ?? 60_000;
	let dex: Uint8Array | null = null;
	let run: Run | null = null, starting: Promise<Run> | null = null, stopping: Promise<void> | null = null;
	// A process was started and UI_GONE_SH has not passed since.
	let unchecked = false;
	let calls = 0, idle: AbortController | null = null;

	/** What p resolves with, or null when ms of the clock pass first. */
	const timed = async <T>(p: Promise<T>, ms: number): Promise<T | null> => {
		if (ms <= 0) return null;
		const wake = new AbortController();
		try {
			return await Promise.race([p, clock.sleep(ms, wake.signal).then(() => null)]);
		} finally {
			wake.abort();
		}
	};
	/** A signal that aborts after ms of the clock, and its release. */
	const limit = (ms: number) => {
		const ac = new AbortController(), wake = new AbortController();
		clock.sleep(ms, wake.signal).then(() => ac.abort(new Error("the ui helper's phone did not answer")), () => {});
		return { signal: ac.signal, done: () => wake.abort() };
	};

	async function start(): Promise<Run> {
		await stopping?.catch(() => {});
		dex ??= await o.dex();
		const want = await sha256(dex);
		const l = limit(START_MS);
		try {
			const w = await vm.exec("sh", ["-c", WRITE_SH], { user: 0, input: dex, signal: l.signal });
			if (w.exitCode !== 0 || w.stdout.split(/\s/)[0] !== want) throw new Error("the ui helper's dex did not arrive whole in the phone");
		} finally {
			l.done();
		}
		const p = await vm.spawn("sh", ["-c", UI_START_SH], { pty: false, user: 0 });
		unchecked = true;
		void p.stderr.cancel().catch(() => {});
		let ready!: (line: string | null) => void;
		const first = new Promise<string | null>((r) => (ready = r));
		const r: Run = { p, stdin: p.stdin.getWriter(), waits: [], ended: false, done: Promise.resolve() };
		const end = () => {
			if (r.ended) return;
			r.ended = true;
			ready(null);
			for (const w of r.waits.splice(0)) w.reject(ended());
		};
		r.done = (async () => {
			const rd = p.stdout.getReader(), text = new TextDecoder();
			let part = "", seen = false;
			try {
				for (;;) {
					const { done, value } = await rd.read();
					if (done) break;
					part += text.decode(value, { stream: true });
					for (let i; (i = part.indexOf("\n")) >= 0; ) {
						const line = part.slice(0, i);
						part = part.slice(i + 1);
						if (!seen) { seen = true; ready(line); continue; }
						r.waits.shift()?.resolve(line);
					}
				}
			} catch {
				// a lost connection ends the run as an exit does
			}
			end();
		})();
		void p.ended.then(end, end);
		const line = await timed(first, START_MS);
		if (line !== '{"ready":true}') {
			p.kill("KILL");
			end();
			throw new Error("the ui helper did not start");
		}
		return r;
	}

	function ready(): Promise<Run> {
		if (run && !run.ended && !stopping) return Promise.resolve(run);
		return (starting ??= start().then((r) => (run = r)).finally(() => (starting = null)));
	}

	async function ask(req: string, signal: AbortSignal): Promise<string> {
		signal.throwIfAborted();
		calls++;
		idle?.abort();
		idle = null;
		try {
			const r = await abortable(ready(), signal);
			return await send(r, req, signal);
		} finally {
			if (--calls === 0) armIdle();
		}
	}

	function send(r: Run, req: string, signal: AbortSignal): Promise<string> {
		return new Promise<string>((resolve, reject) => {
			if (signal.aborted) return reject(signal.reason);
			if (r.ended) return reject(ended());
			const onAbort = () => reject(signal.reason);
			const w: Wait = {
				resolve: (line) => { signal.removeEventListener("abort", onAbort); resolve(line); },
				reject: (e) => { signal.removeEventListener("abort", onAbort); reject(e); },
			};
			signal.addEventListener("abort", onAbort, { once: true });
			r.waits.push(w);
			r.stdin.write(`${req}\n`).catch(() => {});
		});
	}

	function armIdle() {
		const ac = new AbortController();
		idle = ac;
		clock.sleep(idleMs, ac.signal).then(() => {
			if (idle !== ac) return;
			idle = null;
			stop().catch(() => {});
		}, () => {});
	}

	async function halt(): Promise<void> {
		idle?.abort();
		idle = null;
		await starting?.catch(() => {});
		const r = run;
		if (!unchecked) return;
		const t0 = clock.now();
		if (r && !r.ended) {
			await r.stdin.close().catch(() => {});
			if ((await timed(r.done.then(() => true), KILL_MS)) === null) {
				r.p.kill("KILL");
				await timed(r.done, STOP_MS - (clock.now() - t0));
			}
		}
		if (run === r) run = null;
		for (;;) {
			const left = STOP_MS - (clock.now() - t0);
			if (left <= 0) throw new Error("the ui helper did not stop");
			const l = limit(left);
			const gone = await vm.exec("sh", ["-c", UI_GONE_SH], { user: 0, signal: l.signal }).then((x) => x.exitCode === 0, () => false).finally(l.done);
			if (gone) {
				unchecked = false;
				return;
			}
			const gap = Math.min(GONE_EVERY_MS, STOP_MS - (clock.now() - t0));
			if (gap > 0) await clock.sleep(gap);
		}
	}

	function stop(): Promise<void> {
		return (stopping ??= halt().finally(() => (stopping = null)));
	}

	return {
		async tree(signal) {
			const line = await ask("tree", signal);
			if (!line.startsWith('{"gen":')) throw failed(line);
			return line;
		},
		async setText(gen, index, text, signal) {
			if (!Number.isInteger(gen) || !Number.isInteger(index) || gen < 0 || index < 0) throw new RangeError("setText takes a tree's gen and a node's index");
			const line = await ask(`settext ${gen} ${index} ${base64(text)}`, signal);
			const a = parse(line);
			if (a?.ok === true) return "set";
			if (a?.ok === false && (a.why === "stale" || a.why === "refused")) return a.why;
			throw failed(line);
		},
		async apps(user, signal) {
			const line = await ask(`apps ${user ? 1 : 0}`, signal);
			const a = parse(line)?.apps;
			if (!Array.isArray(a)) throw failed(line);
			return a.map((x: unknown) => {
				const { p, l, v } = (x ?? {}) as Record<string, unknown>;
				if (typeof p !== "string" || typeof l !== "string" || typeof v !== "string") throw failed(line);
				return { package: p, label: l, version: v };
			});
		},
		stop,
		get running() {
			return !!run && !run.ended;
		},
	};
}

/** p, or the signal's reason as soon as it aborts. */
function abortable<T>(p: Promise<T>, signal: AbortSignal): Promise<T> {
	return new Promise<T>((resolve, reject) => {
		const onAbort = () => reject(signal.reason);
		signal.addEventListener("abort", onAbort, { once: true });
		p.then(resolve, reject).finally(() => signal.removeEventListener("abort", onAbort));
	});
}

function parse(line: string): Record<string, unknown> | null {
	try {
		const v: unknown = JSON.parse(line);
		return v && typeof v === "object" ? (v as Record<string, unknown>) : null;
	} catch {
		return null;
	}
}

/** The helper's own error word (an exception's class name) when it sent one; never the line itself. */
function failed(line: string): Error {
	const why = parse(line)?.error;
	return new Error(`the ui helper could not answer${typeof why === "string" && /^[\w.$]{1,80}$/.test(why) ? ` (${why})` : ""}`);
}

function base64(text: string): string {
	const u = new TextEncoder().encode(text);
	let s = "";
	for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000));
	return btoa(s);
}

async function sha256(b: Uint8Array): Promise<string> {
	const d = new Uint8Array(await crypto.subtle.digest("SHA-256", b as Uint8Array<ArrayBuffer>));
	return Array.from(d, (x) => x.toString(16).padStart(2, "0")).join("");
}
