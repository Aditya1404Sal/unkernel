// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// One phone's agent session: the person's consent (the link's Accept), its states, one call at a time, the pause at
// the person's input, Stop, the hand-over (ask_person) and the tools on the phone. The store's `agent` shows it.
import type { KernelHandle } from "../../js/core/instance.ts";
import { agentAct, type ActPhone, type AgentAct, type AgentKey, type Direction } from "./agent-act.ts";
import { pageClock, type AgentClock } from "./agent-clock.ts";
import { AgentError, type AgentCode } from "./agent-error.ts";
import { kwUiDex, uiHelper, type UiHelper } from "./agent-helper.ts";
import { takeShot } from "./agent-shot.ts";
import { Refs, parseTree, type Locator, type Target, type UiTree } from "./agent-tree.ts";
import type { TouchDevice } from "./android-input.ts";
import { REASON_CHARS, STEP_CHARS, androidUi, uiAgent, uiAgentStep, type AgentState, type AskKind, type CrashKind } from "./android-ui.ts";

export type AgentTool = "screenshot" | "snapshot" | "tap" | "fill" | "type" | "press" | "swipe" | "scroll" | "wait_for" | "install_app" | "launch_app" | "stop_app" | "list_apps" | "open_url" | "logs" | "crashes" | "ask_person";

/** The app tools (agent-apps.ts); android.ts passes them in. */
export interface AgentApps {
	list(user: boolean, s: AbortSignal): Promise<{ apps: { package: string; label: string; version: string }[] }>;
	launch(o: { package?: string; label?: string }, s: AbortSignal): Promise<{ package: string; activity: string; ms: number }>;
	stop(pkg: string, s: AbortSignal): Promise<{ stopped: true }>;
	openUrl(url: string, s: AbortSignal): Promise<{ opened: true }>;
	install(file: File, s: AbortSignal): Promise<{ package: string; label: string; version: string }>;
	logs(o: { package?: string; since?: string; max?: number; filter?: string }, s: AbortSignal): Promise<{ lines: string[]; cursor: string }>;
	crashes(since?: string): { rows: { time: string; package: string; kind: CrashKind; head: string; text: string }[]; cursor: string };
}

export interface AgentApi {
	/** The phone's machine serves exec: phone n, the person's or one an agent opened. */
	ready(vm: KernelHandle, phone: number, by: "person" | "agent"): void;
	/** The person's Accept, or an opened tab's vouched agent: calls may come. */
	accept(): void;
	/** The AI is gone: the call in flight answers why, the state is off; a stopped phone stays stopped (until accept() or goOn()). */
	letGo(why: "link_ended" | "link_lost"): void;
	/** Rejects with an AgentError; any other error becomes timeout, and the helper stops. */
	call(tool: AgentTool, args: Record<string, unknown>, signal: AbortSignal): Promise<Record<string, unknown>>;
	/** Before the person's input reaches the phone: it pauses a driving AI, and is "I'll do it" while the card is up. */
	personInput(kind: "touch" | "key" | "nav" | "file" | "device"): void;
	/** The hand-over card's I'll do it ("person") or Let the AI do it ("ai"); handBack: the person's turn ends. */
	choose(by: "person" | "ai"): void;
	handBack(): void;
	resume(): void;
	/** Stop; on a person's phone it turns the link off too (linkOff). */
	stop(): void;
	/** After Stop: Let the AI go on while the AI still holds the phone, else the Stopped badge's dismiss (off). */
	goOn(): void;
	/** Waits for the action in flight and stops the helper (rejects when it would not stop); calls answer phone_busy until afterSnapshot. */
	beforeSnapshot(): Promise<void>;
	afterSnapshot(): void;
	machineEnded(): void;
	onState(f: (s: AgentState, step: string | null) => void): () => void;
	/** Each call's tool, time and whether it answered without an error; no texts, no names. */
	readonly runs: readonly { tool: AgentTool; ms: number; ok: boolean }[];
}

/** A driving AI with no call for this long is only accepted again; "Let the AI type it" lasts as long. */
export const DRIVE_IDLE_MS = 300_000, SECRET_MS = 300_000;
const RUNS_MAX = 500, FILL_MAX = 2000, TYPE_MAX = 500, WAIT_MAX = 50_000, ASK_WAIT_MS = 45_000, URL_MAX = 2000;

const TEXT = {
	link_ended: "the phone's AI link is off: ask your user to turn it on again and send you the new link",
	link_lost: "the connection to the phone was lost: call connect_phone again with the link",
	no_phone: "this phone's machine has ended: call list_phones",
	saving: "the phone is saving: wait a few seconds, then call again",
	starting: "the phone is starting: wait a few seconds, then call again",
	paused_by_person: "the person touched the phone, so you are paused until they press Resume AI: ask the person in your chat",
	stopped_by_person: "the person stopped you on this phone: ask the person in your chat",
	person_turn: "it is the person's turn on this phone: call ask_person again with the same kind and reason to wait until they hand back",
	failed: "the phone did not answer; try the call again",
	cancelled: "the call was cancelled",
} as const;
const fail = (code: AgentCode, text: string) => new AgentError(code, text);
const bad = (text: string) => new AgentError("bad_target", text);

const TOOLS: ReadonlySet<string> = new Set<AgentTool>(["screenshot", "snapshot", "tap", "fill", "type", "press", "swipe", "scroll", "wait_for", "install_app", "launch_app", "stop_app", "list_apps", "open_url", "logs", "crashes", "ask_person"]);
const KEY_NAMES: Readonly<Record<AgentKey, string>> = {
	BACK: "Back", HOME: "Home", APPS: "Apps", ENTER: "Enter", TAB: "Tab", DEL: "Delete", ESCAPE: "Escape", DPAD_UP: "Up", DPAD_DOWN: "Down", DPAD_LEFT: "Left", DPAD_RIGHT: "Right",
};
const DIRECTIONS: readonly Direction[] = ["up", "down", "left", "right"];
const ASK_KINDS: readonly AskKind[] = ["password", "code", "payment", "captcha", "confirm", "other"];
/** The states in which an accepted AI holds the phone (a save shows them as saving). */
const HOLDS: ReadonlySet<AgentState> = new Set(["accepted", "driving", "paused", "asking", "person"]);

type Choice = "person" | "ai" | "waiting" | "stopped";
/** ask_person's question: its card while it waits; the person's choice, kept for the AI's next ask_person when none waits. */
interface Ask { kind: AskKind; reason: string; choice: "person" | "ai" | null; wait: ((c: Choice) => void) | null }
/** The call that runs: its tool, its abort, and its own end (the next call starts after it). */
interface Run { tool: AgentTool; ac: AbortController; ended: Promise<void> }
/** A call's checked arguments: the step it shows (null: none) and its work. */
interface Plan { step: string | null; work: (s: AbortSignal) => Promise<Record<string, unknown>> }

/** One line of plain text, at most max code points: no control or direction characters, spaces folded. */
const plain = (s: string, max: number) => [...s.replace(/[\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, "").replace(/[\p{Cc}\u2028\u2029\s]+/gu, " ").trim()].slice(0, max).join("");
const record = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** p, or the signal's reason as soon as it aborts. */
function raced<T>(p: Promise<T>, s: AbortSignal): Promise<T> {
	if (s.aborted) return Promise.reject(s.reason);
	return new Promise<T>((resolve, reject) => {
		const onAbort = () => reject(s.reason);
		s.addEventListener("abort", onAbort, { once: true });
		p.then(resolve, reject).finally(() => s.removeEventListener("abort", onAbort));
	});
}

export function agentSession(o: {
	draw: (force: boolean) => boolean | null;
	canvas: () => HTMLCanvasElement;
	touch: () => TouchDevice;
	key: (code: number, down: boolean) => void;
	clock?: AgentClock;
	helper?: typeof uiHelper;
	linkOff?: () => void;
	apps?: (vm: KernelHandle, helper: UiHelper) => AgentApps;
}): AgentApi {
	const clock = o.clock ?? pageClock;
	const listeners = new Set<(s: AgentState, step: string | null) => void>();
	const runs: { tool: AgentTool; ms: number; ok: boolean }[] = [];
	let vm: KernelHandle | null = null, phone: number | null = null, by: "person" | "agent" = "person";
	let helper: UiHelper | null = null, phoneNow: ActPhone | null = null, act: AgentAct | null = null, apps: AgentApps | null = null;
	let refs = new Refs();
	/** The last snapshot's names by ref, for the steps. */
	const names = new Map<string, string>();
	let st: AgentState = "off", held = false, saving = false, ended = false;
	let step: string | null = null, ask: Ask | null = null, secretUntil = 0;
	let current: Run | null = null, chain: Promise<void> = Promise.resolve(), idle: AbortController | null = null;
	let shot: { w: number; h: number } | null = null, changedAt = clock.now(), told = "";

	const no = () => phone ?? androidUi.get().agent.phone;
	const shown = (): AgentState => (saving && HOLDS.has(st) ? "saving" : st);
	function publish() {
		const s = shown();
		const open = ask && (st === "asking" || st === "person") ? { kind: ask.kind, reason: ask.reason } : null;
		uiAgent(no(), () => ({ state: s, step, ask: open }));
		const k = JSON.stringify([s, step]);
		if (k === told) return;
		told = k;
		for (const f of [...listeners]) f(s, step);
	}
	const row = (text: string, who: "ai" | "person") => uiAgentStep(no(), text, who);
	const stopHelper = () => void helper?.stop().catch(() => {});
	const secretOk = () => clock.now() < secretUntil;
	const stopIdle = () => {
		idle?.abort();
		idle = null;
	};
	/** A driving AI with no call for DRIVE_IDLE_MS is only accepted again. */
	function armIdle() {
		stopIdle();
		if (st !== "driving" || current) return;
		const ac = (idle = new AbortController());
		clock.sleep(DRIVE_IDLE_MS, ac.signal).then(() => {
			if (idle !== ac) return;
			idle = null;
			if (st === "driving" && !current) {
				st = "accepted";
				publish();
			}
		}, () => {});
	}

	/** The newest picture drawn now (force: also when it is not new); a new one moves changedAt. */
	const look = (force: boolean) => {
		const r = o.draw(force);
		if (r === true) changedAt = clock.now();
		return r;
	};
	const actPhone = (v: KernelHandle, h: UiHelper): ActPhone => ({
		tree: async (s) => parseTree(await h.tree(s)),
		setText: (t, n, text, s) => h.setText(t.gen, n.index, text, s),
		touch: { tablet: (x, y) => o.touch().tablet(x, y), finger: (d) => o.touch().finger(d), back: () => o.touch().back() },
		key: (code, down) => o.key(code, down),
		async allApps(s) {
			const r = await v.exec("input", ["keyevent", "KEYCODE_ALL_APPS"], { signal: s });
			if (r.exitCode !== 0) throw new Error("input keyevent KEYCODE_ALL_APPS failed");
		},
		draw: () => look(false),
		shot: () => shot,
	});

	/** Lifts the AI's finger and keys at once, then ends the call in flight with why; an ask in flight answers `choice` when given. */
	function interrupt(why: AgentError, choice?: Choice) {
		act?.release();
		const r = current;
		if (!r) return;
		if (r.tool === "ask_person" && choice && ask?.wait) give(ask, choice);
		else r.ac.abort(why);
	}
	/** The person's choice to the ask in flight, else kept for the AI's next ask_person. */
	function give(a: Ask, c: Choice) {
		if (a.wait) {
			if (ask === a) ask = null;
			a.wait(c);
		} else if (c === "person" || c === "ai") a.choice = c;
	}

	/** Why this call cannot run now, if it cannot. */
	function check(tool: AgentTool, args: Record<string, unknown>) {
		if (ended) throw fail("no_phone", TEXT.no_phone);
		if (st === "stopped") throw fail("stopped_by_person", TEXT.stopped_by_person);
		if (!held) throw fail("link_ended", TEXT.link_ended);
		if (saving) throw fail("phone_busy", TEXT.saving);
		if (!vm || !act) throw fail("phone_busy", TEXT.starting);
		if (st === "paused") throw fail("paused_by_person", TEXT.paused_by_person);
		if (st === "person" && !(tool === "ask_person" && sameAsk(args))) throw fail("person_turn", TEXT.person_turn);
	}
	const reasonOf = (args: Record<string, unknown>) => plain(typeof args.reason === "string" ? args.reason : "", REASON_CHARS);
	const sameAsk = (args: Record<string, unknown>) => !!ask && ask.kind === args.kind && ask.reason === reasonOf(args);

	// Arguments: the program checks them against its schema; these say what is wrong when one is not as it should be.
	const str = (a: Record<string, unknown>, k: string, max: number, need = false): string | undefined => {
		const v = a[k];
		if (v === undefined && !need) return undefined;
		if (typeof v !== "string" || [...v].length > max) throw bad(`${k} is a text of at most ${max} characters`);
		return v;
	};
	const num = (a: Record<string, unknown>, k: string, min: number, max: number, whole: boolean): number | undefined => {
		const v = a[k];
		if (v === undefined) return undefined;
		if (typeof v !== "number" || !(v >= min && v <= max) || (whole && !Number.isInteger(v))) throw bad(`${k} is a ${whole ? "whole " : ""}number from ${min} to ${max}`);
		return v;
	};
	const flag = (a: Record<string, unknown>, k: string): boolean | undefined => {
		const v = a[k];
		if (v !== undefined && typeof v !== "boolean") throw bad(`${k} is true or false`);
		return v;
	};
	const pick = <T extends string>(a: Record<string, unknown>, k: string, of: readonly T[], need = false): T | undefined => {
		const v = a[k];
		if (v === undefined && !need) return undefined;
		if (!of.includes(v as T)) throw bad(`${k} is one of ${of.join(", ")}`);
		return v as T;
	};
	const target = (a: Record<string, unknown>, k: string, need = false): Target | undefined => {
		const v = a[k];
		if (v === undefined && !need) return undefined;
		if (!record(v) || !(typeof v.ref === "string" || record(v.locator) || (typeof v.x === "number" && typeof v.y === "number"))) throw bad(`${k} is a ref, a locator, or x and y`);
		return v as Target;
	};
	const locator = (a: Record<string, unknown>, k: string): Locator | undefined => {
		const v = a[k];
		if (v === undefined) return undefined;
		if (!record(v)) throw bad(`${k} is a locator`);
		return v as Locator;
	};
	const needApps = (tool: AgentTool) => {
		if (!apps) throw bad(`this page has no ${tool}`);
		return apps;
	};

	/** A target in a step: "Sign in" (quoted), a ref, or "at x, y". */
	function place(t: Target): string {
		if ("ref" in t) return names.get(t.ref) ?? t.ref;
		if ("locator" in t) {
			const l = t.locator, words = l.name ?? l.text ?? l.desc;
			return words ? JSON.stringify(words) : (l.id ?? l.role ?? "an element");
		}
		return `at ${Math.round(t.x)}, ${Math.round(t.y)}`;
	}
	const typed = (text: string) => {
		const n = [...text].length;
		return `Type ${n} character${n === 1 ? "" : "s"}`;
	};

	function plan(tool: AgentTool, a: Record<string, unknown>): Plan {
		const own = typeof a.step === "string" ? plain(a.step, STEP_CHARS) || null : null;
		const step = (engine: string) => own ?? plain(engine, STEP_CHARS);
		const A = act!;
		switch (tool) {
			case "screenshot": {
				const max = num(a, "max", 256, 1600, true) ?? 1024, format = pick(a, "format", ["png", "jpeg"] as const) ?? "png";
				return {
					step: null,
					work: async () => {
						const r = await takeShot({ draw: look, canvas: o.canvas(), max, format, now: () => clock.now(), changed: () => changedAt });
						shot = { w: r.width, h: r.height };
						return r;
					},
				};
			}
			case "snapshot": {
				const filter = pick(a, "filter", ["interactive", "all"] as const) ?? "interactive";
				return {
					step: null,
					work: async (s) => {
						const t: UiTree = await phoneNow!.tree(s);
						const r = refs.snapshot(t, filter);
						names.clear();
						for (const n of r.nodes) names.set(n.ref, n.name ? JSON.stringify(n.name) : n.role);
						return r;
					},
				};
			}
			case "tap": {
				const t = target(a, "target", true)!, long = flag(a, "long") ?? false;
				return { step: step(`${long ? "Long press" : "Tap"} ${place(t)}`), work: (s) => A.tap(t, { long }, s) };
			}
			case "fill": {
				const t = target(a, "target", true)!, text = str(a, "text", FILL_MAX, true)!, submit = flag(a, "submit") ?? false;
				const ok = secretOk();
				return { step: step(typed(text)), work: (s) => A.fill(t, text, { submit, secretOk: ok }, s) };
			}
			case "type": {
				const text = str(a, "text", TYPE_MAX, true)!;
				const ok = secretOk();
				return { step: step(typed(text)), work: (s) => A.type(text, { secretOk: ok }, s) };
			}
			case "press": {
				const k = pick(a, "key", Object.keys(KEY_NAMES) as AgentKey[], true)!;
				return { step: step(`Press ${KEY_NAMES[k]}`), work: (s) => A.press(k, s) };
			}
			case "swipe": {
				const from = target(a, "from", true)!, to = target(a, "to"), direction = pick(a, "direction", DIRECTIONS);
				const distance = num(a, "distance", 0.1, 0.9, false), duration_ms = num(a, "duration_ms", 1, 10_000, true);
				const o2 = { from, ...(to ? { to } : {}), ...(direction ? { direction } : {}), ...(distance !== undefined ? { distance } : {}), ...(duration_ms !== undefined ? { duration_ms } : {}) };
				return { step: step(direction ? `Swipe ${direction}` : `Swipe to ${to ? place(to) : "a point"}`), work: (s) => A.swipe(o2, s) };
			}
			case "scroll": {
				const direction = pick(a, "direction", DIRECTIONS, true)!, within = target(a, "within"), until = locator(a, "until"), max = num(a, "max", 1, 10, true);
				const o2 = { direction, ...(within ? { within } : {}), ...(until ? { until } : {}), ...(max !== undefined ? { max } : {}) };
				return { step: step(`Scroll ${direction}${until ? ` to ${place({ locator: until })}` : ""}`), work: (s) => A.scroll(o2, s) };
			}
			case "wait_for": {
				const t = target(a, "target"), state = pick(a, "state", ["visible", "hidden", "enabled"] as const), idleOnly = flag(a, "idle") ?? false;
				const timeout_ms = num(a, "timeout_ms", 0, WAIT_MAX, true);
				const o2 = { ...(t ? { target: t } : {}), ...(state ? { state } : {}), idle: idleOnly, ...(timeout_ms !== undefined ? { timeout_ms } : {}) };
				return { step: step(idleOnly || !t ? "Wait until the screen is still" : `Wait for ${place(t)}`), work: (s) => A.waitFor(o2, s) };
			}
			case "install_app": {
				const x = needApps(tool), file = a.file;
				if (!(typeof File !== "undefined" && file instanceof File)) throw bad("install_app needs the package file");
				return { step: step("Install an app"), work: (s) => x.install(file, s) };
			}
			case "launch_app": {
				const x = needApps(tool), pkg = str(a, "package", 255), label = str(a, "label", 200);
				if (!pkg && !label) throw bad("launch_app takes a package or a label");
				return { step: step(`Open ${label ?? pkg}`), work: (s) => x.launch({ ...(pkg ? { package: pkg } : {}), ...(label ? { label } : {}) }, s) };
			}
			case "stop_app": {
				const x = needApps(tool), pkg = str(a, "package", 255, true)!;
				return { step: step(`Stop ${pkg}`), work: (s) => x.stop(pkg, s) };
			}
			case "list_apps": {
				const x = needApps(tool), user = flag(a, "user") ?? true;
				return { step: null, work: (s) => x.list(user, s) };
			}
			case "open_url": {
				const x = needApps(tool), url = str(a, "url", URL_MAX, true)!;
				return { step: step("Open a link"), work: (s) => x.openUrl(url, s) };
			}
			case "logs": {
				const x = needApps(tool), pkg = str(a, "package", 255), since = str(a, "since", 200), max = num(a, "max", 1, 500, true), filter = str(a, "filter", 200);
				const o2 = { ...(pkg ? { package: pkg } : {}), ...(since !== undefined ? { since } : {}), ...(max !== undefined ? { max } : {}), ...(filter !== undefined ? { filter } : {}) };
				return { step: null, work: (s) => x.logs(o2, s) };
			}
			case "crashes": {
				const x = needApps(tool), since = str(a, "since", 200);
				return { step: null, work: async () => x.crashes(since) };
			}
			case "ask_person": {
				const kind = pick(a, "kind", ASK_KINDS, true)!, reason = reasonOf(a), wait = num(a, "wait_ms", 0, WAIT_MAX, true) ?? ASK_WAIT_MS;
				if (!reason) throw bad("reason is a few words for the person");
				return { step: null, work: (s) => askPerson(kind, reason, wait, s) };
			}
		}
	}

	/** The card, or the same card again; the person's choice, or waiting after waitMs. */
	async function askPerson(kind: AskKind, reason: string, waitMs: number, s: AbortSignal): Promise<{ choice: Choice }> {
		s.throwIfAborted();
		const same = ask !== null && ask.kind === kind && ask.reason === reason;
		if (same && ask!.choice) {
			const choice = ask!.choice;
			ask = null;
			return { choice };
		}
		if (!same) {
			ask = { kind, reason, choice: null, wait: null };
			secretUntil = 0;
			st = "asking";
			row(`Needs you: ${reason}`, "ai");
			publish();
		}
		const a = ask!;
		return new Promise<{ choice: Choice }>((resolve, reject) => {
			const timer = new AbortController();
			const end = (f: () => void) => {
				if (a.wait !== answer) return;
				a.wait = null;
				timer.abort();
				s.removeEventListener("abort", onAbort);
				f();
			};
			const answer = (c: Choice) => end(() => resolve({ choice: c }));
			const onAbort = () => end(() => reject(s.reason));
			a.wait = answer;
			s.addEventListener("abort", onAbort, { once: true });
			clock.sleep(waitMs, timer.signal).then(() => answer("waiting"), () => {});
		});
	}

	/** A call that passed check(): accepted, or an ask the AI moved on from, becomes driving; its step shows. */
	function begin(tool: AgentTool, shownStep: string | null) {
		stopIdle();
		if (tool !== "ask_person" && (st === "accepted" || st === "asking")) {
			if (st === "asking") ask = null;
			st = "driving";
		}
		if (shownStep) {
			step = shownStep;
			row(shownStep, "ai");
		}
		publish();
	}

	function answerOf(e: unknown, run: Run | null, signal: AbortSignal): AgentError {
		const why: unknown = run?.ac.signal.reason;
		if (run?.ac.signal.aborted && why instanceof AgentError) return why;
		if (signal.aborted) return fail("timeout", TEXT.cancelled);
		if (e instanceof AgentError) return e;
		stopHelper();
		return fail("timeout", TEXT.failed);
	}

	async function call(tool: AgentTool, args: Record<string, unknown>, signal: AbortSignal): Promise<Record<string, unknown>> {
		const t0 = clock.now(), before = chain;
		let ok = false, run: Run | null = null, free!: () => void;
		chain = new Promise<void>((r) => (free = r));
		try {
			if (!TOOLS.has(tool) || !record(args)) throw bad("there is no such tool, or its arguments are no object");
			await raced(before, signal);
			check(tool, args);
			const p = plan(tool, args);
			const ac = new AbortController(), s = AbortSignal.any([signal, ac.signal]);
			begin(tool, p.step);
			const op = p.work(s);
			run = current = { tool, ac, ended: op.then(() => {}, () => {}) };
			const r = await raced(op, s);
			ok = true;
			return r;
		} catch (e) {
			throw answerOf(e, run, signal);
		} finally {
			runs.push({ tool, ms: Math.round(clock.now() - t0), ok });
			if (runs.length > RUNS_MAX) runs.shift();
			// The next call starts once this one, or the one before it, has ended.
			const r = run;
			if (!r) void before.then(free);
			else void r.ended.then(() => {
				if (current === r) {
					current = null;
					armIdle();
				}
				free();
			});
		}
	}

	function letGo(why: "link_ended" | "link_lost") {
		interrupt(fail(why, TEXT[why]));
		stopIdle();
		stopHelper();
		held = false;
		ask = null;
		secretUntil = 0;
		step = null;
		if (st !== "stopped") st = "off";
		publish();
	}

	function choose(who: "person" | "ai") {
		const a = ask;
		if (st !== "asking" || !a) return;
		if (who === "person") {
			act?.release();
			if (current && current.tool !== "ask_person") current.ac.abort(fail("person_turn", TEXT.person_turn));
			st = "person";
			row("You took over", "person");
			publish();
			return;
		}
		const types = a.kind === "password" || a.kind === "code";
		if (types) secretUntil = clock.now() + SECRET_MS;
		st = "driving";
		row(types ? "You let the AI type it" : "You let the AI do it", "person");
		give(a, "ai");
		publish();
		armIdle();
	}

	return {
		ready(v, n, b) {
			phone = n;
			by = b;
			if (vm === v && !ended) return publish();
			vm = v;
			ended = false;
			helper = (o.helper ?? uiHelper)(v, { dex: kwUiDex, clock });
			refs = new Refs();
			names.clear();
			shot = null;
			changedAt = clock.now();
			phoneNow = actPhone(v, helper);
			act = agentAct(phoneNow, refs, clock);
			apps = o.apps?.(v, helper) ?? null;
			uiAgent(n, () => ({ by: b }));
			publish();
		},
		accept() {
			const was = held;
			held = true;
			if (st === "off" || (st === "stopped" && !was)) {
				st = "accepted";
				publish();
			}
		},
		letGo,
		call,
		personInput(_kind) {
			if (st === "asking") return choose("person");
			if (st !== "driving") return;
			interrupt(fail("paused_by_person", TEXT.paused_by_person));
			stopIdle();
			st = "paused";
			row("You touched the phone", "person");
			publish();
		},
		choose,
		handBack() {
			const a = ask;
			if (st !== "person" || !a) return;
			st = "driving";
			row("You handed back", "person");
			give(a, "person");
			publish();
			armIdle();
		},
		resume() {
			if (st !== "paused") return;
			st = "driving";
			row("You resumed the AI", "person");
			publish();
			armIdle();
		},
		stop() {
			if (!HOLDS.has(st)) return;
			interrupt(fail("stopped_by_person", TEXT.stopped_by_person), "stopped");
			stopIdle();
			stopHelper();
			ask = null;
			secretUntil = 0;
			st = "stopped";
			row("You stopped the AI", "person");
			publish();
			// The design's Stop on a person's phone turns the link off: the AI is let go and the state stays stopped.
			if (by === "person") {
				if (o.linkOff) o.linkOff();
				else letGo("link_ended");
			}
		},
		goOn() {
			if (st !== "stopped") return;
			if (held) {
				st = "accepted";
				row("You let the AI go on", "person");
			} else st = "off";
			publish();
		},
		async beforeSnapshot() {
			saving = true;
			publish();
			const r = current;
			if (r && r.tool !== "ask_person") await r.ended;
			await helper?.stop();
		},
		afterSnapshot() {
			if (!saving) return;
			saving = false;
			publish();
			armIdle();
		},
		machineEnded() {
			interrupt(fail("no_phone", TEXT.no_phone));
			stopIdle();
			stopHelper();
			helper = null;
			phoneNow = null;
			act = null;
			apps = null;
			vm = null;
			ended = true;
			held = false;
			saving = false;
			ask = null;
			secretUntil = 0;
			step = null;
			shot = null;
			names.clear();
			st = "off";
			uiAgent(no(), () => ({ steps: [] }));
			publish();
		},
		onState(f) {
			listeners.add(f);
			return () => void listeners.delete(f);
		},
		runs,
	};
}
