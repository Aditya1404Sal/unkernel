// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// Unit tests for a phone's agent session (src/android-agent.ts): consent, the states, one call at a time, the pause on
// the person's input, Stop, the hand-over, snapshots and the machine's end, on a fake machine, ui helper, touch device,
// canvas and clock; and android.ts's wiring of it, from its source. Every text is made up.
//
//   node --test web/test/android-agent.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { KernelHandle } from "../../js/core/instance.ts";
import { pacedClock, type AgentClock } from "../src/agent-clock.ts";
import { AgentError, type AgentCode } from "../src/agent-error.ts";
import { UI_GONE_SH, type UiHelper } from "../src/agent-helper.ts";
import { DRIVE_IDLE_MS, SECRET_MS, agentSession, type AgentApps, type AgentTool } from "../src/android-agent.ts";
import { agentOf, androidUi } from "../src/android-ui.ts";
import { LOGIN_TREE } from "./agent-trees.ts";
import { fakeClock } from "./fake-clock.ts";

const flush = async () => { for (let i = 0; i < 30; i++) await new Promise<void>((r) => setImmediate(r)); };


type Outcome<T> = { ok: T } | { error: unknown } | "pending";
/** How p stands once the microtasks ran, with no time passing. */
async function outcome<T>(p: Promise<T>): Promise<Outcome<T>> {
	let r: Outcome<T> = "pending";
	p.then((v) => (r = { ok: v }), (e: unknown) => (r = { error: e }));
	await flush();
	return r as Outcome<T>;
}
const codeOf = (r: Outcome<unknown>) => (typeof r === "object" && "error" in r ? (r.error instanceof AgentError ? r.error.code : `not an AgentError: ${String(r.error)}`) : JSON.stringify(r));

/** A canvas whose shots encode to a few bytes. */
function fakeCanvas(w: number, h: number): HTMLCanvasElement {
	const c: Record<string, unknown> = {
		width: w, height: h,
		getContext: () => ({ drawImage: () => {} }),
		toBlob: (cb: (b: Blob | null) => void, mime: string) => queueMicrotask(() => cb(new Blob([new Uint8Array([1, 2, 3])], { type: mime }))),
		ownerDocument: { createElement: () => fakeCanvas(0, 0) },
	};
	return c as unknown as HTMLCanvasElement;
}

let phones = 10;
/**
 * A session on a fake phone: its touch device and keys write `events` (moves, down, up, key N down), the helper reads
 * `line()` and records its stops in events too, the app tools record their calls. by: whose phone; link: whether Stop
 * has the link to turn off (linkOff lets the AI go, as the link does).
 */
function world(o: { by?: "person" | "agent"; link?: boolean; clock?: AgentClock } = {}) {
	const c = fakeClock();
	const phone = ++phones;
	const h = {
		events: [] as string[], line: () => LOGIN_TREE, picture: (): boolean | null => false, draws: [] as boolean[], trees: 0, texts: [] as string[],
		helperStops: 0, stopFails: false, linkOffs: 0, apps: [] as string[], execs: [] as string[][], treeError: null as Error | null,
		// Runs inside the helper's tree read, before its error: the phone's state changes while the call runs.
		inTree: null as (() => void) | null,
	};
	const vm = {
		async exec(file: string, args: string[]) {
			h.execs.push([file, ...args]);
			return { exitCode: args[1] === UI_GONE_SH && h.stopFails ? 1 : 0, stdout: "", stderr: "", signal: null };
		},
	} as unknown as KernelHandle;
	const helper: UiHelper = {
		async tree(s) {
			s.throwIfAborted();
			h.trees++;
			h.inTree?.();
			if (h.treeError) throw h.treeError;
			return h.line();
		},
		async setText(_gen, _index, text, s) {
			s.throwIfAborted();
			h.texts.push(text);
			return "set";
		},
		apps: async () => [],
		async stop() {
			h.helperStops++;
			h.events.push("helper stop");
			const r = await vm.exec("sh", ["-c", UI_GONE_SH]);
			if (r.exitCode !== 0) throw new Error("the ui helper did not stop");
		},
		running: true,
	};
	const device = {
		tablet: (x: number, y: number) => void h.events.push(`move ${x.toFixed(3)} ${y.toFixed(3)}`),
		finger: (down: boolean) => void h.events.push(down ? "down" : "up"),
		back: () => void h.events.push("back"),
	};
	const apps: AgentApps = {
		list: async () => (h.apps.push("list"), { apps: [] }),
		launch: async () => (h.apps.push("launch"), { package: "org.example.notes", activity: ".Main", ms: 1 }),
		stop: async () => (h.apps.push("stop"), { stopped: true }),
		openUrl: async () => (h.apps.push("open"), { opened: true }),
		install: async () => (h.apps.push("install"), { package: "org.example.notes", label: "Notes", version: "1" }),
		logs: async () => (h.apps.push("logs"), { lines: [], cursor: "0" }),
		crashes: () => (h.apps.push("crashes"), { rows: [], cursor: "0" }),
	};
	const s = agentSession({
		draw: (force) => (h.draws.push(force), h.picture()),
		canvas: () => fakeCanvas(1080, 1920),
		touch: () => device,
		key: (code, down) => void h.events.push(`key ${code} ${down ? "down" : "up"}`),
		clock: o.clock ?? c.clock,
		helper: () => helper,
		...(o.link === false ? {} : { linkOff: () => { h.linkOffs++; s.letGo("link_ended"); } }),
		apps: () => apps,
	});
	s.ready(vm, phone, o.by ?? "person");
	const ui = () => agentOf(androidUi.get(), phone);
	const call = (tool: AgentTool, args: Record<string, unknown> = {}, signal = new AbortController().signal) => s.call(tool, args, signal);
	/** The call's AgentError code once the clock ran it. */
	const fails = async (p: Promise<unknown>, code: AgentCode) => {
		try {
			await c.run(p);
		} catch (e) {
			assert.ok(e instanceof AgentError, String(e));
			assert.equal(e.code, code, e.message);
			return e;
		}
		assert.fail(`no ${code}`);
	};
	return { c, h, s, vm, device, ui, call, fails, phone };
}

const SIGN_IN = { locator: { role: "button", name: "Sign in", exact: true } };
const PASSWORD = { locator: { role: "textbox", name: "Password" } };
/** A slow swipe: its finger stays down for 2 s. */
const SWIPE = { from: { x: 540, y: 1200, space: "screen" }, direction: "up", duration_ms: 2000 };

/** Accepted, and driving after one call. */
async function driving(w: ReturnType<typeof world>) {
	w.s.accept();
	await w.c.run(w.call("snapshot"));
	assert.equal(w.ui().state, "driving");
}

test("session: before accept() a call answers link_ended; letGo(why) answers the call in flight with why and the state is off", async () => {
	const w = world();
	await w.fails(w.call("snapshot"), "link_ended");
	await w.fails(w.call("tap", { target: SIGN_IN }), "link_ended");
	assert.deepEqual([w.ui().state, w.h.trees, w.h.events], ["off", 0, []], "nothing of the phone before Accept");
	for (const why of ["link_lost", "link_ended"] as const) {
		w.s.accept();
		assert.equal(w.ui().state, "accepted");
		const p = w.call("swipe", SWIPE);
		await w.c.advance(500);
		assert.equal(w.h.events.filter((e) => e === "down").length - w.h.events.filter((e) => e === "up").length, 1, "the finger is down");
		const before = w.h.events.length;
		w.s.letGo(why);
		assert.equal(w.h.events[before], "up", "the finger lifted first");
		assert.equal(codeOf(await outcome(p)), why, "at once");
		assert.equal(w.ui().state, "off");
		await w.fails(w.call("snapshot"), "link_ended");
	}
	// The AI is gone: an ask in flight answers why too.
	w.s.accept();
	const ask = w.call("ask_person", { kind: "confirm", reason: "made-up reason" });
	await w.c.advance(10);
	w.s.letGo("link_lost");
	assert.equal(codeOf(await outcome(ask)), "link_lost");
	assert.deepEqual([w.ui().state, w.ui().ask], ["off", null]);
});

test("session: one call at a time: the next starts once the one before has ended, also past a queued call that was cancelled", async () => {
	const w = world();
	w.s.accept();
	const first = w.call("swipe", SWIPE);
	await w.c.advance(100);
	const ac = new AbortController();
	const queued = w.call("snapshot", {}, ac.signal);
	const third = w.call("tap", { target: SIGN_IN });
	ac.abort();
	const trees = w.h.trees;
	assert.equal(codeOf(await outcome(queued)), "timeout", "a cancelled call answers at once");
	await w.c.advance(500);
	assert.deepEqual([w.h.events.filter((e) => e === "down").length, w.h.trees], [1, trees], "the tap waits for the swipe");
	await w.c.run(first);
	await w.c.run(third);
	const firstUp = w.h.events.indexOf("up"), downs = w.h.events.flatMap((e, i) => (e === "down" ? [i] : []));
	assert.ok(downs.length === 2 && downs[1]! > firstUp, "the tap's finger after the swipe's lift");
});

test("session: driving starts at the first call and goes back to accepted after 5 minutes without one", async () => {
	assert.equal(DRIVE_IDLE_MS, 300_000);
	const w = world();
	w.s.accept();
	assert.equal(w.ui().state, "accepted");
	await w.c.advance(DRIVE_IDLE_MS * 2);
	assert.equal(w.ui().state, "accepted", "no call yet");
	await w.c.run(w.call("tap", { target: SIGN_IN }));
	assert.equal(w.ui().state, "driving");
	await w.c.advance(DRIVE_IDLE_MS - 1000);
	assert.equal(w.ui().state, "driving");
	await w.c.run(w.call("snapshot"));
	await w.c.advance(DRIVE_IDLE_MS - 1);
	assert.equal(w.ui().state, "driving", "each call starts the 5 minutes again");
	await w.c.advance(1);
	assert.equal(w.ui().state, "accepted");
	// Back in accepted a touch changes nothing, and the next call drives again.
	w.s.personInput("touch");
	assert.equal(w.ui().state, "accepted");
	await w.c.run(w.call("snapshot"));
	assert.equal(w.ui().state, "driving");
	// A call that runs long keeps it driving.
	const p = w.call("wait_for", { target: { locator: { name: "nothing like this" } }, timeout_ms: 50_000 });
	await w.c.advance(40_000);
	assert.equal(w.ui().state, "driving");
	await w.c.run(p);
});

test("session: a touch, a key, Back, a dropped APK and a Device change each pause at once, in driving with or without a call in flight", async () => {
	for (const kind of ["touch", "key", "nav", "file", "device"] as const) {
		const w = world();
		await driving(w);
		// With a call in flight: the swipe's finger is down.
		const p = w.call("swipe", SWIPE);
		await w.c.advance(400);
		assert.match(w.h.events.at(-1)!, /^move /, kind);
		const before = w.h.events.length;
		w.s.personInput(kind);
		assert.deepEqual(w.h.events.slice(before), ["up"], `${kind}: release() ran before anything else`);
		assert.equal(codeOf(await outcome(p)), "paused_by_person", `${kind}: at once`);
		assert.equal(w.ui().state, "paused");
		await w.c.advance(5000);
		assert.equal(w.h.events.length, before + 1, `${kind}: nothing more reached the phone`);
		// Later calls answer the same until resume(), with nothing of the phone.
		const trees = w.h.trees;
		for (const [tool, args] of [["snapshot", {}], ["tap", { target: SIGN_IN }], ["screenshot", {}], ["logs", {}]] as const) await w.fails(w.call(tool, args), "paused_by_person");
		assert.deepEqual([w.h.trees, w.h.apps.length], [trees, 0]);
		w.s.resume();
		assert.equal(w.ui().state, "driving");
		await w.c.run(w.call("snapshot"));
		// Without a call in flight.
		w.s.personInput(kind);
		assert.equal(w.ui().state, "paused");
		await w.fails(w.call("snapshot"), "paused_by_person");
		w.s.resume();
		await w.c.run(w.call("tap", { target: SIGN_IN }));
		const rows = w.ui().steps.filter((x) => x.by === "person").map((x) => x.text);
		assert.deepEqual(rows, ["You resumed the AI", "You touched the phone", "You resumed the AI", "You touched the phone"], kind);
	}
});

test("session: a person's input while accepted, person, stopped or off changes nothing", async () => {
	const kinds = ["touch", "key", "nav", "file", "device"] as const;
	const off = world();
	for (const k of kinds) off.s.personInput(k);
	assert.equal(off.ui().state, "off");
	const accepted = world();
	accepted.s.accept();
	for (const k of kinds) accepted.s.personInput(k);
	assert.equal(accepted.ui().state, "accepted");
	await accepted.c.run(accepted.call("snapshot"));
	assert.equal(accepted.ui().state, "driving", "the first call drives");
	const person = world();
	person.s.accept();
	const ask = person.call("ask_person", { kind: "code", reason: "made-up reason" });
	await person.c.advance(10);
	person.s.choose("person");
	for (const k of kinds) person.s.personInput(k);
	assert.deepEqual([person.ui().state, await outcome(ask)], ["person", "pending"], "the person's turn goes on, the ask still waits");
	person.s.handBack();
	assert.deepEqual(await outcome(ask), { ok: { choice: "person" } });
	const stopped = world({ by: "agent" });
	await driving(stopped);
	stopped.s.stop();
	for (const k of kinds) stopped.s.personInput(k);
	assert.equal(stopped.ui().state, "stopped");
	const rows = (w: ReturnType<typeof world>) => w.ui().steps.filter((x) => x.text === "You touched the phone").length;
	assert.deepEqual([rows(off), rows(accepted), rows(person), rows(stopped)], [0, 0, 0, 0]);
});

test("session: a person's press in the middle of the AI's typing ends it before the press reaches the phone", async () => {
	const w = world();
	await driving(w);
	const p = w.call("type", { text: "Abcdefghij" });
	await w.c.advance(45);
	assert.ok(w.h.events.some((e) => e === "key 42 down"), "Shift for the A");
	// As android.ts does it: personInput first, then the person's key goes to the phone.
	w.s.personInput("key");
	w.h.events.push("person key 48 down");
	assert.equal(codeOf(await outcome(p)), "paused_by_person");
	await w.c.advance(5000);
	const at = w.h.events.indexOf("person key 48 down");
	const ai = w.h.events.slice(0, at).filter((e) => e.startsWith("key "));
	const held = new Map<string, number>();
	for (const e of ai) {
		const [, code, way] = e.split(" ");
		held.set(code!, (held.get(code!) ?? 0) + (way === "down" ? 1 : -1));
	}
	assert.ok([...held.values()].every((n) => n === 0), `every key the AI pressed was up first: ${ai.join(", ")}`);
	assert.deepEqual(w.h.events.slice(at + 1), [], "no key of the AI's after the person's");
});

test("session: the AI's own taps never pause it", async () => {
	const w = world();
	w.s.accept();
	await w.c.run(w.call("tap", { target: SIGN_IN }));
	await w.c.run(w.call("press", { key: "BACK" }));
	await w.c.run(w.call("swipe", { from: { x: 540, y: 1200, space: "screen" }, direction: "up" }));
	await w.c.run(w.call("type", { text: "ok" }));
	assert.equal(w.ui().state, "driving");
	assert.ok(w.h.events.filter((e) => e === "down").length >= 2 && w.h.events.some((e) => e.startsWith("key 158")), "they reached the touch device and the keys");
	assert.deepEqual(w.ui().steps.filter((x) => x.by === "person"), []);
});

test("session: stop() ends the call and stops the helper; a person's phone calls linkOff, an agent's phone waits for goOn()", async () => {
	const agent = world({ by: "agent" });
	await driving(agent);
	const p = agent.call("swipe", SWIPE);
	await agent.c.advance(300);
	const before = agent.h.events.length;
	agent.s.stop();
	assert.equal(agent.h.events[before], "up", "the finger first");
	assert.equal(codeOf(await outcome(p)), "stopped_by_person");
	assert.deepEqual([agent.ui().state, agent.h.helperStops, agent.h.linkOffs], ["stopped", 1, 0]);
	await agent.fails(agent.call("snapshot"), "stopped_by_person");
	agent.s.accept();
	agent.s.resume();
	assert.equal(agent.ui().state, "stopped", "only Let the AI go on gives it back");
	agent.s.goOn();
	assert.equal(agent.ui().state, "accepted");
	await agent.c.run(agent.call("snapshot"));
	assert.equal(agent.ui().state, "driving");
	assert.deepEqual(agent.ui().steps.filter((x) => x.by === "person").map((x) => x.text), ["You let the AI go on", "You stopped the AI"]);
	// An ask in flight answers stopped.
	const ask = agent.call("ask_person", { kind: "payment", reason: "made-up reason" });
	await agent.c.advance(10);
	agent.s.stop();
	assert.deepEqual(await outcome(ask), { ok: { choice: "stopped" } });
	assert.deepEqual([agent.ui().state, agent.ui().ask], ["stopped", null]);

	const person = world();
	await driving(person);
	person.s.stop();
	assert.deepEqual([person.ui().state, person.h.helperStops >= 1, person.h.linkOffs], ["stopped", true, 1]);
	person.s.goOn();
	assert.equal(person.ui().state, "off", "on a person's phone it is the card's dismiss: the AI was let go");
	await person.fails(person.call("snapshot"), "link_ended");
});

test("session: Stop on a person's phone ends the link and stays stopped", async () => {
	const w = world();
	await driving(w);
	w.s.stop();
	assert.deepEqual([w.h.linkOffs, w.ui().state], [1, "stopped"], "linkOff's letGo keeps stopped");
	w.s.letGo("link_ended");
	w.s.letGo("link_lost");
	assert.equal(w.ui().state, "stopped");
	await w.fails(w.call("snapshot"), "stopped_by_person");
	// A new accept() (the mode on again, a new AI) gives a fresh hold.
	w.s.accept();
	assert.equal(w.ui().state, "accepted");
	await w.c.run(w.call("snapshot"));
	assert.equal(w.ui().state, "driving");
	// With no link to turn off, Stop still lets the AI go.
	const lone = world({ link: false });
	await driving(lone);
	lone.s.stop();
	assert.equal(lone.ui().state, "stopped");
	lone.s.goOn();
	assert.equal(lone.ui().state, "off");
	await lone.fails(lone.call("snapshot"), "link_ended");
});

test("session: Stop before the AI holds a person's phone (connecting after Accept) stops it all the same and turns the link off", async () => {
	const w = world();
	assert.equal(w.ui().state, "off");
	w.s.stop();
	assert.deepEqual([w.ui().state, w.h.linkOffs], ["stopped", 1], "AI stopped, as after every Stop; linkOff's letGo keeps it");
	assert.deepEqual(w.ui().steps.filter((x) => x.by === "person").map((x) => x.text), ["You stopped the AI"]);
	await w.fails(w.call("snapshot"), "stopped_by_person");
	w.s.goOn();
	assert.equal(w.ui().state, "off", "its cross: no AI was held");
	// A phone the AI opened has nothing to stop before its AI holds it.
	const opened = world({ by: "agent" });
	opened.s.stop();
	assert.deepEqual([opened.ui().state, opened.ui().steps.length, opened.h.linkOffs], ["off", 0, 0]);
});

test("session: an error that is no AgentError answers timeout and stops the helper", async () => {
	const w = world();
	w.s.accept();
	w.h.line = () => "not a tree";
	const e = await w.fails(w.call("snapshot"), "timeout");
	assert.equal(e.message, "the phone did not answer; try the call again");
	assert.equal(w.h.helperStops, 1);
	w.h.line = () => LOGIN_TREE;
	w.h.treeError = new Error("the ui helper ended");
	await w.fails(w.call("tap", { target: SIGN_IN }), "timeout");
	assert.equal(w.h.helperStops, 2);
	// An AgentError goes as it is, and the helper stays.
	w.h.treeError = null;
	await w.fails(w.call("tap", { target: { locator: { role: "button", name: "Sign in" } } }), "ambiguous");
	await w.fails(w.call("tap", { target: { ref: "e999" } }), "stale_ref");
	assert.equal(w.h.helperStops, 2);
	assert.equal(w.ui().state, "driving");
});

test("session: an error that is no AgentError answers the phone's own state when it changed during the call", async () => {
	type W = ReturnType<typeof world>;
	const cases: Array<[string, AgentCode, string, (w: W) => void]> = [
		["the machine ended", "no_phone", "this phone's machine has ended: call list_phones", (w) => w.s.machineEnded()],
		["a save began", "phone_busy", "the phone is saving: wait a few seconds, then call again", (w) => void w.s.beforeSnapshot()],
		["the AI was let go", "link_ended", "the phone's AI link is off: ask your user to turn it on again and send you the new link", (w) => w.s.letGo("link_ended")],
		["the person stopped it", "stopped_by_person", "the person stopped you on this phone: ask the person in your chat", (w) => w.s.stop()],
		["the person touched the phone", "paused_by_person", "the person touched the phone, so you are paused until they press Resume AI: ask the person in your chat", (w) => w.s.personInput("touch")],
	];
	for (const [what, code, text, change] of cases) {
		const w = world({ by: "agent" });
		await driving(w);
		w.h.treeError = new Error("the ui helper ended");
		w.h.inTree = () => {
			w.h.inTree = null;
			change(w);
		};
		const e = await w.fails(w.call("snapshot"), code);
		assert.equal(e.message, text, what);
	}
});

test("session: during the person's turn a screenshot, a tree, logs and crashes all answer person_turn", async () => {
	const w = world();
	await driving(w);
	const first = w.call("ask_person", { kind: "password", reason: "made-up reason", wait_ms: 1000 });
	await w.c.advance(10);
	w.s.choose("person");
	assert.deepEqual([w.ui().state, w.ui().ask], ["person", { kind: "password", reason: "made-up reason" }]);
	// One call at a time: the AI's next calls come once its ask answered waiting.
	await w.c.advance(1000);
	assert.deepEqual(await outcome(first), { ok: { choice: "waiting" } });
	const trees = w.h.trees, draws = w.h.draws.length;
	const tools: Array<[AgentTool, Record<string, unknown>]> = [["screenshot", {}], ["snapshot", {}], ["logs", {}], ["crashes", {}], ["list_apps", {}], ["tap", { target: SIGN_IN }],
		["ask_person", { kind: "other", reason: "another made-up reason" }]];
	for (const [tool, args] of tools) await w.fails(w.call(tool, args), "person_turn");
	assert.deepEqual([w.h.trees, w.h.draws.length, w.h.apps, w.h.events.filter((e) => e === "down").length], [trees, draws, [], 0], "nothing of the phone, nothing done");
	const ask = w.call("ask_person", { kind: "password", reason: "made-up reason" });
	await w.c.advance(10);
	assert.equal(await outcome(ask), "pending", "the same ask waits for the hand back");
	w.s.handBack();
	assert.deepEqual(await outcome(ask), { ok: { choice: "person" } });
	await w.c.run(w.call("logs"));
	assert.deepEqual(w.h.apps, ["logs"]);
});

test("session: ask_person: I'll do it, then Hand back, answers person; the same ask again keeps one card; wait_ms answers waiting", async () => {
	const w = world();
	w.s.accept();
	const ask = { kind: "payment", reason: "Pay 18.40 for a made-up order" };
	const first = w.call("ask_person", { ...ask, wait_ms: 1000 });
	await w.c.advance(10);
	assert.deepEqual([w.ui().state, w.ui().ask], ["asking", ask]);
	await w.c.advance(990);
	assert.deepEqual(await outcome(first), { ok: { choice: "waiting" } });
	assert.equal(w.ui().state, "asking", "the card stays");
	const again = w.call("ask_person", { ...ask, wait_ms: 1000 });
	await w.c.advance(10);
	assert.equal(w.ui().steps.filter((x) => x.text === `Needs you: ${ask.reason}`).length, 1, "one card");
	w.s.choose("person");
	assert.deepEqual([w.ui().state, w.ui().ask], ["person", ask]);
	await w.c.advance(990);
	assert.deepEqual(await outcome(again), { ok: { choice: "waiting" } }, "the person's turn waits past wait_ms");
	const third = w.call("ask_person", { ...ask, wait_ms: 50_000 });
	await w.c.advance(20_000);
	w.s.handBack();
	assert.deepEqual(await outcome(third), { ok: { choice: "person" } });
	assert.deepEqual([w.ui().state, w.ui().ask], ["driving", null]);
	assert.deepEqual(w.ui().steps.slice(0, 3).map((x) => [x.text, x.by]), [["You handed back", "person"], ["You took over", "person"], [`Needs you: ${ask.reason}`, "ai"]]);
	// A choice with no ask in flight waits for the same ask.
	const code = { kind: "code", reason: "Type the made-up code" };
	assert.deepEqual(await w.c.run(w.call("ask_person", { ...code, wait_ms: 0 })), { choice: "waiting" });
	w.s.choose("ai");
	assert.deepEqual([w.ui().state, w.ui().ask, w.ui().steps[0]!.text], ["driving", null, "You let the AI type it"]);
	assert.deepEqual(await w.c.run(w.call("ask_person", code)), { choice: "ai" });
	// While the card is up, reads answer and actions answer person_turn; the card stays.
	const confirm = { kind: "confirm", reason: "made-up confirm" };
	await w.c.run(w.call("ask_person", { ...confirm, wait_ms: 0 }));
	assert.equal(w.ui().state, "asking");
	const reads: Array<[AgentTool, Record<string, unknown>]> = [["screenshot", {}], ["snapshot", {}], ["wait_for", { idle: true, timeout_ms: 500 }], ["list_apps", {}], ["logs", {}], ["crashes", {}]];
	for (const [tool, args] of reads) await w.c.run(w.call(tool, args));
	assert.deepEqual([w.ui().state, w.ui().ask], ["asking", confirm]);
	const actions: Array<[AgentTool, Record<string, unknown>]> = [["tap", { target: SIGN_IN }], ["press", { key: "BACK" }], ["swipe", SWIPE], ["scroll", { direction: "down" }],
		["launch_app", { package: "org.example.notes" }], ["stop_app", { package: "org.example.notes" }], ["open_url", { url: "https://example.org/" }]];
	for (const [tool, args] of actions) assert.match((await w.fails(w.call(tool, args), "person_turn")).message, /^waiting for the person's answer to ask_person/);
	assert.deepEqual([w.ui().state, w.ui().ask], ["asking", confirm]);
	assert.deepEqual([w.h.apps, w.h.events.filter((e) => e === "down" || e.startsWith("key")).length], [["list", "logs", "crashes"], 0], "no action reached the phone");
	await w.c.run(w.call("ask_person", { ...confirm, wait_ms: 0 }));
	assert.equal(w.ui().steps.filter((x) => x.text === `Needs you: ${confirm.reason}`).length, 1, "the same card");
	w.s.choose("ai");
	// The reason is cut at 120 characters, as one line.
	const long = w.call("ask_person", { kind: "other", reason: `${"a".repeat(100)}\n${"b".repeat(100)}`, wait_ms: 0 });
	await w.c.run(long);
	assert.equal(w.ui().ask!.reason, `${"a".repeat(100)} ${"b".repeat(19)}`);
});

test("session: a choice kept for the AI's next ask_person ends at its other calls and at the idle drop", async () => {
	const w = world();
	w.s.accept();
	const ask = { kind: "confirm", reason: "made-up confirm" };
	const handedBack = async () => {
		assert.deepEqual(await w.c.run(w.call("ask_person", { ...ask, wait_ms: 0 })), { choice: "waiting" });
		w.s.choose("person");
		w.s.handBack();
	};
	await handedBack();
	assert.deepEqual(await w.c.run(w.call("ask_person", ask)), { choice: "person" }, "the AI's next call");
	// The AI moved on first: the same ask later is a new card.
	await handedBack();
	await w.c.run(w.call("snapshot"));
	const later = w.call("ask_person", { ...ask, wait_ms: 1000 });
	await w.c.advance(10);
	assert.equal(await outcome(later), "pending");
	assert.equal(w.ui().state, "asking");
	await w.c.advance(1000);
	assert.deepEqual(await outcome(later), { ok: { choice: "waiting" } });
	// No call for five minutes: the same.
	w.s.choose("person");
	w.s.handBack();
	await w.c.advance(DRIVE_IDLE_MS);
	assert.equal(w.ui().state, "accepted");
	assert.deepEqual(await w.c.run(w.call("ask_person", { ...ask, wait_ms: 0 })), { choice: "waiting" });
});

test("session: a press on the phone while the card is up is I'll do it, and that press reaches the phone", async () => {
	const w = world();
	w.s.accept();
	const ask = w.call("ask_person", { kind: "captcha", reason: "made-up reason" });
	await w.c.advance(10);
	// As android.ts does it: personInput first, then the press goes to the touch device.
	w.s.personInput("touch");
	w.device.tablet(0.5, 0.5);
	w.device.finger(true);
	assert.equal(w.ui().state, "person");
	await w.c.advance(1000);
	assert.deepEqual(w.h.events, ["move 0.500 0.500", "down"], "the press is there, and nothing lifted it");
	assert.equal(await outcome(ask), "pending");
	w.device.finger(false);
	w.s.handBack();
	assert.deepEqual(await outcome(ask), { ok: { choice: "person" } });
});

test("session: fill into a password field needs the person's choice, which ends with the next ask", async () => {
	assert.equal(SECRET_MS, 300_000);
	const w = world();
	w.s.accept();
	await w.fails(w.call("fill", { target: PASSWORD, text: "made-up-pass" }), "password_field");
	assert.deepEqual(w.h.texts, [], "nothing typed");
	// Let the AI do it for a payment is no choice for a password.
	await w.c.run(w.call("ask_person", { kind: "payment", reason: "made-up reason", wait_ms: 0 }));
	w.s.choose("ai");
	await w.fails(w.call("fill", { target: PASSWORD, text: "made-up-pass" }), "password_field");
	const ask = w.call("ask_person", { kind: "password", reason: "made-up reason" });
	await w.c.advance(10);
	w.s.choose("ai");
	assert.deepEqual(await outcome(ask), { ok: { choice: "ai" } });
	assert.deepEqual(await w.c.run(w.call("fill", { target: PASSWORD, text: "made-up-pass" })), { filled: 12 });
	assert.deepEqual(await w.c.run(w.call("fill", { target: PASSWORD, text: "made-up-pass2" })), { filled: 13 });
	// The next ask ends it.
	await w.c.run(w.call("ask_person", { kind: "other", reason: "another made-up reason", wait_ms: 0 }));
	w.s.choose("ai");
	await w.fails(w.call("fill", { target: PASSWORD, text: "made-up-pass" }), "password_field");
	// So do 5 minutes, and Stop.
	await w.c.run(w.call("ask_person", { kind: "password", reason: "made-up reason", wait_ms: 0 }));
	w.s.choose("ai");
	await w.c.advance(SECRET_MS - 1000);
	await w.c.run(w.call("fill", { target: PASSWORD, text: "x" }));
	await w.c.advance(1000);
	await w.fails(w.call("fill", { target: PASSWORD, text: "x" }), "password_field");
	const agent = world({ by: "agent" });
	agent.s.accept();
	await agent.c.run(agent.call("ask_person", { kind: "password", reason: "made-up reason", wait_ms: 0 }));
	agent.s.choose("ai");
	agent.s.stop();
	agent.s.goOn();
	await agent.fails(agent.call("fill", { target: PASSWORD, text: "x" }), "password_field");
	assert.deepEqual(w.h.texts, ["made-up-pass", "made-up-pass2", "x"]);
});

test("session: beforeSnapshot waits for the action in flight, stops the helper and answers calls phone_busy until afterSnapshot; the consent comes back", async () => {
	const w = world();
	await driving(w);
	const tap = w.call("tap", { target: SIGN_IN });
	await w.c.advance(20);
	let held = false;
	const before = w.s.beforeSnapshot().then(() => (held = true));
	assert.equal(w.ui().state, "saving");
	await flush();
	assert.deepEqual([held, w.h.helperStops], [false, 0], "the tap runs on");
	const r = await w.c.run(tap);
	assert.match(String(r.tapped), /^e\d+$/);
	await before;
	assert.equal(w.h.events.indexOf("helper stop") > w.h.events.lastIndexOf("up"), true, "the helper stopped after the tap's finger lifted");
	for (const tool of ["snapshot", "tap", "screenshot", "ask_person"] as const) await w.fails(w.call(tool, { target: SIGN_IN, kind: "other", reason: "r" }), "phone_busy");
	w.s.afterSnapshot();
	assert.equal(w.ui().state, "driving", "the consent as it was");
	await w.c.run(w.call("snapshot"));
	// An ask in flight is no action: the save does not wait for it, and it answers after.
	const ask = w.call("ask_person", { kind: "confirm", reason: "made-up reason" });
	await w.c.advance(10);
	await w.c.run(w.s.beforeSnapshot());
	assert.equal(w.ui().state, "saving");
	w.s.afterSnapshot();
	assert.equal(w.ui().state, "asking");
	w.s.choose("ai");
	assert.deepEqual(await outcome(ask), { ok: { choice: "ai" } });
	// With no AI, a save shows nothing.
	const none = world();
	await none.c.run(none.s.beforeSnapshot());
	assert.equal(none.ui().state, "off");
	none.s.afterSnapshot();
	assert.equal(none.ui().state, "off");
	// A paused AI is still paused after the save.
	const paused = world();
	await driving(paused);
	paused.s.personInput("touch");
	await paused.c.run(paused.s.beforeSnapshot());
	paused.s.afterSnapshot();
	assert.equal(paused.ui().state, "paused");
});

test("session: beforeSnapshot rejects when UI_GONE_SH fails, so no save is made", async () => {
	const w = world();
	await driving(w);
	w.h.stopFails = true;
	await assert.rejects(w.c.run(w.s.beforeSnapshot()), /the ui helper did not stop/);
	assert.ok(w.h.execs.some((x) => x[2] === UI_GONE_SH));
	// The page's refusal path calls afterSnapshot: the AI goes on.
	w.s.afterSnapshot();
	w.h.stopFails = false;
	assert.equal(w.ui().state, "driving");
	await w.c.run(w.call("snapshot"));
});

test("session: machineEnded answers the call in flight no_phone, stops the helper and clears steps", async () => {
	const w = world();
	await driving(w);
	await w.c.run(w.call("tap", { target: SIGN_IN }));
	assert.ok(w.ui().steps.length > 0);
	const p = w.call("swipe", SWIPE);
	await w.c.advance(300);
	w.s.machineEnded();
	assert.equal(codeOf(await outcome(p)), "no_phone");
	assert.equal(w.h.events.filter((e) => e === "up").length, w.h.events.filter((e) => e === "down").length, "the finger lifted");
	assert.deepEqual([w.h.helperStops, w.ui().steps, w.ui().state, w.ui().step], [1, [], "off", null]);
	await w.fails(w.call("snapshot"), "no_phone");
});

test("session: a step is the agent's text cut at 80 characters, or the engine's own; typed text never shows", async () => {
	const w = world();
	w.s.accept();
	const snap = await w.c.run(w.call("snapshot"));
	assert.deepEqual(Object.keys(snap).sort(), ["nodes", "text"]);
	const ref = (snap.nodes as Array<{ ref: string; name: string }>).find((n) => n.name === "Sign in")!.ref;
	const steps: string[] = [];
	const run = async (tool: AgentTool, args: Record<string, unknown>) => {
		await w.c.run(w.call(tool, args));
		steps.push(w.ui().step!);
	};
	await run("tap", { target: { ref } });
	await run("tap", { target: SIGN_IN, long: true });
	await run("tap", { target: { x: 540.4, y: 960, space: "screen" } });
	await run("tap", { target: SIGN_IN, step: `  ${"Compare the delivery times ".repeat(4)}\n<b>now</b>` });
	await run("fill", { target: { locator: { role: "textbox", name: "Email" } }, text: "made-up-1234" });
	await run("type", { text: "made up txt!" });
	await run("press", { key: "BACK" });
	await run("swipe", { from: { x: 540, y: 1200, space: "screen" }, direction: "up" });
	await run("scroll", { direction: "down" });
	await run("tap", { target: SIGN_IN, step: "\u202eMade-up\u0007 step\u2028two" });
	assert.deepEqual(steps, [
		'Tap "Sign in"', 'Long press "Sign in"', "Tap at 540, 960", `${"Compare the delivery times ".repeat(4)}<b>now</b>`.slice(0, 80),
		"Type 12 characters", "Type 12 characters", "Press Back", "Swipe up", "Scroll down", "Made-up step two",
	]);
	assert.equal([...steps[3]!].length, 80);
	assert.deepEqual(w.ui().steps.slice(0, steps.length).map((x) => x.text).reverse(), steps, "each a row, newest first");
	assert.ok(w.ui().steps.every((x) => x.by === "ai"));
	const all = JSON.stringify(androidUi.get());
	assert.ok(!all.includes("made-up-1234") && !all.includes("made up txt!"), "the typed text is nowhere in the store");
	assert.deepEqual(w.h.texts, ["made-up-1234"]);
	// Reads leave the step as it was and add no row.
	const rows = w.ui().steps.length;
	await w.c.run(w.call("snapshot"));
	await w.c.run(w.call("screenshot"));
	assert.deepEqual([w.ui().step, w.ui().steps.length], ["Made-up step two", rows]);
});

test("session: runs hold no text", async () => {
	const w = world();
	w.s.accept();
	await w.c.run(w.call("snapshot"));
	await w.c.run(w.call("fill", { target: { locator: { role: "textbox", name: "Email" } }, text: "made-up-secret-77", step: "made-up step words" }));
	await w.fails(w.call("tap", { target: { locator: { name: "Lumen nothing" } } }), "not_found");
	await w.c.run(w.call("ask_person", { kind: "password", reason: "made-up reason words", wait_ms: 0 }));
	assert.deepEqual(w.s.runs.map((r) => [r.tool, r.ok, Object.keys(r).sort().join(",")]), [
		["snapshot", true, "ms,ok,tool"], ["fill", true, "ms,ok,tool"], ["tap", false, "ms,ok,tool"], ["ask_person", true, "ms,ok,tool"],
	]);
	assert.ok(w.s.runs.every((r) => Number.isFinite(r.ms) && r.ms >= 0));
	const text = JSON.stringify(w.s.runs);
	for (const t of ["made-up", "Lumen", "Email", "Sign in", "secret", "reason"]) assert.ok(!text.includes(t), t);
});

test("session: with a paced clock whose base timers fire 1 s late, a tap's wait and its settle end on the beats", async () => {
	// The base: page timers in a hidden tab, each 1 s late; the program beats every 50 ms.
	let now = 0;
	const sleeping = new Set<{ at: number; wake(): void }>();
	const late: AgentClock = {
		now: () => now,
		sleep: (ms, s) => new Promise<void>((resolve, reject) => {
			if (s?.aborted) return reject(s.reason);
			const z = { at: now + ms + 1000, wake: () => { s?.removeEventListener("abort", onAbort); resolve(); } };
			const onAbort = () => { sleeping.delete(z); reject(s!.reason); };
			s?.addEventListener("abort", onAbort, { once: true });
			sleeping.add(z);
		}),
	};
	const paced = pacedClock(late);
	const w = world({ clock: paced });
	w.s.accept();
	const step = async (beat: boolean) => {
		now += 50;
		for (const z of [...sleeping]) if (z.at <= now) { sleeping.delete(z); z.wake(); }
		if (beat) paced.beat();
		await flush();
	};
	const until = async <T>(p: Promise<T>, beat: boolean) => {
		let done = false;
		p.then(() => (done = true), () => (done = true));
		const t0 = now;
		for (let i = 0; i < 400 && !done; i++) await step(beat);
		assert.ok(done);
		return { r: await p, ms: now - t0 };
	};
	const tap = await until(w.call("tap", { target: SIGN_IN }), true);
	assert.ok(tap.ms <= 500, `the tap took ${tap.ms} ms on the beats`);
	const settled = tap.r.settled_ms as number;
	assert.ok(settled >= 300 && settled <= 400, `settled in ${settled} ms`);
	assert.ok(w.h.draws.length >= 6 && w.h.draws.every((f) => f === false), "the session drew the frame itself at each settle check");
	// A shot draws with force first.
	const draws = w.h.draws.length;
	const shot = await until(w.call("screenshot", { max: 512, format: "jpeg" }), true);
	assert.deepEqual([w.h.draws[draws], shot.r.width, shot.r.height, shot.r.mime], [true, 288, 512, "image/jpeg"]);
	// Without the beats the same tap waits on the late timers.
	const slow = await until(w.call("tap", { target: SIGN_IN }), false);
	assert.ok(slow.ms >= 2000, `${slow.ms} ms`);
});

/** A source file as text, comments dropped (a comment may name a call). */
const code = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`\\])\/\/.*$/gm, "$1");
const count = (src: string, s: string) => src.split(s).length - 1;

test("android.ts wires the session: the person's input points, the APK hook, every snapshot's hooks, the machine's end, the harness", () => {
	const src = code("../src/android.ts");
	assert.match(src, /const agentClock = pacedClock\(pageClock\);\nconst agent = agentSession\(\{\n\tdraw: \(force\) => paintNow\?\.\(force\) \?\? null,\n\tcanvas: \(\) => canvas,\n\ttouch: \(\) => touch\.device,/);
	assert.equal(count(src, "agent.ready("), 1);
	assert.match(src, /const ready = \(\) => \{\n\t\tagent\.ready\(vm, androidUi\.get\(\)\.debug\.phone, agentRun \? "agent" : "person"\);\n\t\tlinkRan\(\);\n\t\};\n\tif \(booted\) onBoot\.push\(ready\);\n\telse ready\(\);/, "a boot's and a restore's start");
	assert.equal(count(src, "agent.beforeSnapshot()"), 2, "Save snapshot's hook and Save my phone's (Download, Share, a copy)");
	assert.equal(count(src, "agent.afterSnapshot()"), count(src, "adb.afterSnapshot("), "a save that goes on, a refused Save my phone and a refused Save snapshot");
	assert.equal(count(src, "agent.machineEnded()"), count(src, "adb.machineEnded()") + 1, "beside adb's, and when Android did not start");
	// Each input point calls personInput before the input goes on to the phone.
	assert.match(src, /e\.button === 2\) \{\n\t\t\tagent\.personInput\("nav"\);\n\t\t\tstartProbe\(\);\n\t\t\ttouch\.input\(\{ kind: "context"/);
	assert.match(src, /agent\.personInput\("touch"\);\n\t\tactive = e\.pointerId;/);
	assert.match(src, /if \(!touch\.saving && px !== 0\) agent\.personInput\("touch"\);\n\t\ttouch\.input\(\{ kind: "wheel"/);
	assert.match(src, /if \(down\) \{\n\t\t\tagent\.personInput\("key"\);\n\t\t\tdisplay\.wake\(\);\n\t\t\}\n\t\tfor \(const \[c, d\] of keyEvents/);
	assert.match(src, /agent\.personInput\("nav"\);\n\t\tpress\(\);/);
	for (const id of ["row-back", "row-home", "row-apps"]) assert.match(src, new RegExp(`\\$\\("${id}"\\)\\.onclick = nav\\(`), id);
	assert.match(src, /onTake: \(\) => agent\.personInput\("file"\),/);
	assert.equal(count(src, 'agent.personInput("device");\n\t\treturn '), 3, "the network speed, the device values and their reset");
	assert.match(src, /setNetApi\(\{\n\t\.\.\.netSession,/);
	assert.match(src, /setDeviceApi\(\{\n\t\.\.\.deviceSession,/);
	// The harness only in a dev server or a KW_AGENT_HARNESS build.
	assert.equal(count(src, "androidAgent"), 2, "its type and its one assignment, both in the block below");
	assert.match(src, /if \(import\.meta\.env\.DEV \|\| __KW_AGENT_HARNESS__\) \{\n\t\(window as unknown as \{ androidAgent: unknown \}\)\.androidAgent = \{/);
	const vite = readFileSync(new URL("../vite.config.ts", import.meta.url), "utf8");
	assert.match(vite, /const agentHarness = process\.env\.KW_AGENT_HARNESS === "1";/);
	assert.match(vite, /__KW_AGENT_HARNESS__: JSON\.stringify\(agentHarness\)/);
});

test("android.ts wires the link: Stop's linkOff, a link with each running phone after the human check, its end with the machine and at pagehide, the load's servers for the way back, the harness", () => {
	const src = code("../src/android.ts");
	assert.match(src, /linkOff: \(\) => \{\n\t\tconst link = agentLinkApi\(\);\n\t\tif \(link\) link\.off\("stop"\);\n\t\telse agent\.letGo\("link_ended"\);\n\t\},\n\}\);/);
	// relayFor's servers of this load are the way back; the mode goes on only after the human check's session.
	assert.match(src, /const wispServers = relay\.servers;/);
	assert.match(src, /const net = \(agentNetNow = agentNet\(\{ vm: \(\) => vm, servers: wispServers \}\)\);/);
	assert.match(src, /human: \(\) => humanChecked, session: agent, clock: agentClock,/);
	assert.equal(count(src, "humanChecked = true"), 1);
	assert.match(src, /expiresAt = Date\.now\(\) \+ SESSION\.lifeMs;\n\t\thumanChecked = true;/);
	// Both links' views go to the store with their phone's internet (uiAgentLink: the AI panel's linked mark too).
	assert.equal(src.match(/net, ui: \(l\) => uiAgentLink\(phone, l, net\.via\),/g)?.length, 2);
	assert.match(src, /setAgentLinkApi\(agentLink\(\{/);
	// Made with the running phone; ended at each machine end, where the link answers its calls in flight no_phone before its bye "ended".
	assert.match(src, /else ready\(\);\n\tif \(agentRun\) openedRuns\(vm\);\n\telse startLink\(vm\);/);
	const ends = ["agent.machineEnded();\n\t\tendLink();", "agent.machineEnded();\n\t\t\tendLink();", "agent.machineEnded();\n\tendLink();", "agent.machineEnded();\n\t\tif (linkVm === vm) endLink();"].reduce((n, s) => n + count(src, s), 0);
	assert.equal(ends, count(src, "agent.machineEnded()"), "beside every machine end");
	// A machine's exit ends only its own link, as it clears only its own netVm.
	assert.match(src, /agent\.machineEnded\(\);\n\t\tif \(linkVm === vm\) endLink\(\);\n\t\tif \(netVm === vm\) netVm = null;/);
	assert.match(src, /function startLink\(vm: WorkerKernel\) \{\n\tendLink\(\);\n\tlinkVm = vm;/);
	assert.match(src, /function endLink\(\) \{\n\tagentLinkApi\(\)\?\.off\("ended"\);\n\t\n\tif \(!agentRun\) setAgentLinkApi\(null\);\n\tlinkVm = null;/);
	assert.match(src, /addEventListener\("pagehide", \(\) => agentLinkApi\(\)\?\.pagehide\(\)\);/);
	// The harness's link and net switch, inside its one block.
	const harness = src.slice(src.indexOf("if (import.meta.env.DEV || __KW_AGENT_HARNESS__) {"), src.indexOf("let netVm: WorkerKernel | null = null;"));
	assert.match(harness, /link: \{\n\t\t\ton: \(\) => agentLinkApi\(\)\?\.on\(\), off: \(why: "off" \| "stop" \| "ended" = "off"\) => agentLinkApi\(\)\?\.off\(why\),/);
	assert.match(harness, /accept: \(\) => agentLinkApi\(\)\?\.accept\(\), refuse: \(\) => agentLinkApi\(\)\?\.refuse\(\), copy: \(\) => agentLinkApi\(\)\?\.copy\(\),/);
	assert.match(harness, /netVia: async \(url: string \| null\) => \{/);
	assert.match(harness, /const c = socketChannel\(url, \(\) => n\.closed\(\)\);\n\t\t\tawait n\.toProgram\(c\.ch, c\.ctl\);/);
});
