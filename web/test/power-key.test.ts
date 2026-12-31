// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The key pill's power key (PowerKey.tsx): its place, its menu (powerItems, menuKey), Restart's question, the one
// #row-off, Turn on once the session ended (TurnOn.tsx and the key), and android.ts's wiring: the person's act, Lock
// screen's sleep and the wake after it (screenLock).
//
//   node --test web/test/power-key.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { menuKey } from "../src/android-focus.ts";
import { KEY_WAKEUP, SCREEN_KEY_MS, screenLock } from "../src/android-input.ts";
import { androidUi, askRestart, powerItems, turnOn, turnOnShown, uiEnded, uiError, uiPower } from "../src/android-ui.ts";
import { LOCK_SCREEN_LABEL, POWER_LABEL, RESTART_LABEL, SAVE_HOLDS, TURN_OFF_LABEL, TURN_OFF_NOTE, TURN_ON_LABEL, restartNote } from "../src/wasmdroid-text.ts";
import { loadTsx } from "./load-tsx.ts";
import { byId, find, findAll, runHooks } from "./run-hooks.ts";

const src = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
const part = (name: string) => src(`../src/components/android/${name}`);
/** android.ts without its comments (a comment may name a call). */
const page = () => src("../src/android.ts").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`\\])\/\/.*$/gm, "$1");
/** The text from `from` to the first `to` after it. */
const slice = (s: string, from: string, to: string) => {
	const at = s.indexOf(from);
	assert.ok(at >= 0, from);
	return s.slice(at, s.indexOf(to, at));
};
const menu = () => slice(part("PowerKey.tsx"), 'id="power-menu"', "</div>");
const running = () => ({ ...androidUi.get(), phase: "phone" as const, runningSince: 1, ended: false, saving: false });

test("power: the key is the pill's last key, after a divider, and keeps its room before Start", () => {
	const stage = part("Stage.tsx"), nav = slice(stage, '<nav className="b-nav"', "</nav>");
	const keys = [...nav.matchAll(/<button id="([\w-]+)"|<i className="(b-nav-div)"|<(PowerKey) \/>/g)].map((m) => m[1] ?? m[2] ?? m[3]);
	assert.deepEqual(keys, ["row-back", "row-home", "row-apps", "b-nav-div", "PowerKey"]);
	assert.match(nav, /<i className="b-nav-div" aria-hidden="true" \/>/);
	// A key of the pill, as Back, Home and Apps: before Start the pill keeps its room, hidden and inert.
	assert.match(part("PowerKey.tsx"), /<button ref=\{keyRef\} id="row-power" type="button" className="b-nav-key" aria-haspopup=\{turnsOn \? undefined : "menu"\} aria-expanded=\{turnsOn \? undefined : open\} aria-controls=\{turnsOn \? undefined : "power-menu"\} hidden=\{gone\}/);
	assert.match(stage, /<nav className="b-nav" aria-label="Android's keys" data-landing=\{landing \|\| undefined\} inert=\{landing\}>/);
	const css = src("../src/bench.css");
	assert.match(css, /#android \.b-nav\[data-landing\] \{ visibility: hidden; \}/);
	assert.match(css, /#android \.b-nav-div \{[^}]*width: 1px;[^}]*background: var\(--line\);/);
	assert.equal(POWER_LABEL, "Power");
});

test("power: the menu lists Lock screen, Restart Android and Turn off in that order", () => {
	assert.deepEqual(powerItems(running()).map((i) => [i.id, i.label, i.enabled]), [["lock", "Lock screen", true], ["restart", "Restart Android", true], ["off", "Turn off", true]]);
	assert.equal(powerItems(running()), powerItems({ ...running(), runningSince: 2 }), "one list per state: a selector keeps its reference");
	assert.deepEqual([LOCK_SCREEN_LABEL, RESTART_LABEL, TURN_OFF_LABEL], ["Lock screen", "Restart Android", "Turn off"]);
	assert.equal(TURN_OFF_NOTE, "Stops Android. Turn on starts it again from your saved phone, or fresh.");
	// Lock screen needs a phone that takes keys: not before it is touchable, once it ended, or while a save runs.
	for (const [why, patch] of [["starting", { runningSince: null }], ["ended", { ended: true }], ["saving", { saving: true }]] as const)
		assert.deepEqual(powerItems({ ...running(), ...patch }).map((i) => i.enabled), [false, true, true], why);
	// The menu draws them in that order, each from its entry; it is mounted always and hidden while closed.
	assert.deepEqual([...menu().matchAll(/<PowerItem id="([\w-]+)" item=\{item\("(\w+)"\)\}/g)].map((m) => [m[1], m[2]]),
		[["power-lock", "lock"], ["power-restart", "restart"], ["row-off", "off"]]);
	assert.match(menu(), /^id="power-menu" role="menu" aria-labelledby="row-power" className="b-menu" hidden=\{!open\} onClick=\{picked\}>/);
});

test("power: arrows move, Enter chooses, Esc closes and the focus goes back to #row-power", () => {
	// Down and Up move and wrap, Home and End go to the ends; from the key (no item has the focus) Down is the first.
	assert.deepEqual([menuKey(0, 3, "ArrowDown"), menuKey(2, 3, "ArrowDown"), menuKey(0, 3, "ArrowUp"), menuKey(-1, 3, "ArrowDown"), menuKey(-1, 3, "ArrowUp"),
		menuKey(1, 3, "Home"), menuKey(1, 3, "End")], [{ to: 1 }, { to: 0 }, { to: 2 }, { to: 0 }, { to: 2 }, { to: 0 }, { to: 2 }]);
	// Enter (or Space) chooses the focused item; on the key it is the key's own press.
	assert.deepEqual([menuKey(1, 3, "Enter"), menuKey(1, 3, " "), menuKey(-1, 3, "Enter")], ["choose", "choose", null]);
	assert.deepEqual([menuKey(1, 3, "Escape"), menuKey(-1, 3, "Escape")], ["close", "close"]);
	// Tab (and Shift+Tab) leaves it, as from a menu button: the menu closes and the focus goes on from the key.
	assert.deepEqual([menuKey(1, 3, "Tab"), menuKey(-1, 3, "Tab")], ["leave", "leave"]);
	assert.deepEqual([menuKey(1, 3, "ArrowLeft"), menuKey(1, 3, "a"), menuKey(-1, 0, "ArrowDown")], [null, null, null]);
	// The menu runs those over its items that take a press. Open, the first takes the focus; closed (Esc, a pick, the
	// key, a press outside), a focus left in the menu goes back to the key.
	const key = part("PowerKey.tsx");
	assert.match(key, /const to = menuKey\(list\.indexOf\(document\.activeElement as HTMLButtonElement\), list\.length, e\.key\);/);
	assert.match(key, /if \(to === "close"\) uiPower\(false\);\n\t+else if \(to === "choose"\) \(document\.activeElement as HTMLElement\)\.click\(\);\n\t+else list\[to\.to\]\?\.focus\(\);/);
	assert.match(key, /if \(open\) items\(menuRef\.current\)\[0\]\?\.focus\(\{ preventScroll: true \}\);\n\t+else if \(menuRef\.current\?\.contains\(document\.activeElement\)\) keyRef\.current\?\.focus\(\{ preventScroll: true \}\);/);
	assert.match(key, /useOutsidePress\(boxRef, \(\) => uiPower\(false\), open\);/);
	assert.match(key, /const picked = \(e: MouseEvent\) => \{\n\tif \(\(e\.target as Element\)\.closest\('\[role="menuitem"\]:not\(:disabled\)'\)\) uiPower\(false\);\n\};/);
	// The store's one record of what is open holds it: closed at first.
	assert.equal(androidUi.get().bench.power, false);
	uiPower(true);
	assert.equal(androidUi.get().bench.power, true);
	uiPower(false);
	assert.equal(androidUi.get().bench.power, false);
});

test("power: Tab and Shift+Tab close the menu and move on from the power key; Esc closes it with the focus on the key", async (t) => {
	const { PowerKey } = await loadTsx(new URL("../src/components/android/PowerKey.tsx", import.meta.url)) as { PowerKey: () => null };
	// No DOM: the menu's items, the key and the focus are stand-ins the component's refs and document point to.
	const doc: { activeElement: unknown; addEventListener(): void; removeEventListener(): void } = { activeElement: null, addEventListener() {}, removeEventListener() {} };
	const g = globalThis as { document?: unknown };
	g.document = doc;
	t.after(() => { delete g.document; uiPower(false); });
	const focused: string[] = [];
	const el = (name: string) => ({ name, focus() { focused.push(name); doc.activeElement = this; }, click() {} });
	const list = [el("lock"), el("restart"), el("off")], key = el("key");
	const run = runHooks(PowerKey, {});
	let out = run.render();
	(byId(out, "row-power").props.ref as { current: unknown }).current = key;
	(byId(out, "power-menu").props.ref as { current: unknown }).current = { querySelectorAll: () => list, contains: (x: unknown) => list.includes(x as never) };
	const press = (k: string, shiftKey = false) => {
		const e = { key: k, shiftKey, prevented: false, stopped: false, preventDefault() { e.prevented = true; }, stopPropagation() { e.stopped = true; } };
		(find(out, (x) => x.props.className === "b-power").props.onKeyDown as (e: unknown) => void)(e);
		out = run.render();
		return e;
	};
	for (const shift of [false, true]) {
		uiPower(true);
		out = run.render();
		list[1]!.focus();
		focused.length = 0;
		const e = press("Tab", shift);
		// The key takes the focus first and the browser's own Tab goes on from it: to the next control (Shift: the one before).
		assert.deepEqual([e.prevented, androidUi.get().bench.power, focused], [false, false, ["key"]], shift ? "Shift+Tab" : "Tab");
	}
	uiPower(true);
	out = run.render();
	list[2]!.focus();
	focused.length = 0;
	const esc = press("Escape");
	assert.deepEqual([esc.prevented, androidUi.get().bench.power, focused], [true, false, ["key"]], "Esc: closed, the focus on the key");
	run.unmount();
});

test("power: Restart opens today's restart question", () => {
	androidUi.set({ restartAsk: null });
	askRestart();
	assert.deepEqual(androidUi.get().restartAsk, {}, "Restart Android's question, not a screen size's");
	androidUi.set({ restartAsk: null });
	// The menu's Restart and This phone's #restart run the one action, which RestartQuestion asks.
	assert.match(menu(), /<PowerItem id="power-restart" item=\{item\("restart"\)\} icon=\{<RebootIcon [^\n]*\} onPick=\{askRestart\} \/>/);
	assert.match(part("ThisPhone.tsx"), /<button id="restart" type="button" className="b-item" title=\{note\} aria-label=\{RESTART_LABEL\} aria-description=\{note\} onClick=\{askRestart\}>/);
	assert.match(part("RestartQuestion.tsx"), /<Alert id="restart-ask" open=\{!!ask\}/);
});

test("power: #row-off is rendered once, in the power menu, and This phone's Advanced has no Turn off", () => {
	const files = readdirSync(new URL("../src/components/android/", import.meta.url)).filter((f) => f.endsWith(".tsx"));
	assert.deepEqual(files.filter((f) => part(f).includes('"row-off"')), ["PowerKey.tsx"]);
	assert.equal(part("PowerKey.tsx").split('id="row-off"').length - 1, 1);
	assert.ok(menu().includes('<PowerItem id="row-off" item={item("off")}'));
	const phone = part("ThisPhone.tsx");
	for (const x of ["row-off", "TURN_OFF_LABEL", "TURN_OFF_NOTE", "PowerIcon"]) assert.ok(!phone.includes(x), x);
	// Turn off keeps v12's wiring: android.ts's stop (a save holds it) and its disabled where no machine runs, which
	// React never writes (Turn off is always on in powerItems).
	assert.match(page(), /\$\("row-off"\)\.onclick = stop;/);
	assert.match(page(), /const NEEDS_MACHINE = \[[^\]]*"row-off"/);
	for (const patch of [{}, { ended: true }, { runningSince: null }, { saving: true }]) assert.equal(powerItems({ ...running(), ...patch }).find((i) => i.id === "off")?.enabled, true);
	// No React onClick on the items android.ts wires: android-ids.test.ts checks every id android.ts gives a handler.
});

test("power: a press counts as the person's act, as Back does", () => {
	const p = page();
	assert.match(p, /const power = nav\(/);
	for (const id of ["row-back", "power-lock"]) assert.match(p, new RegExp(`\\$\\("${id}"\\)\\.onclick = nav\\(`), id);
	// nav: nothing while a save runs; else the person's input pauses a driving AI, then the press goes on.
	assert.match(p, /const nav = \(press: \(\) => void\) => \(\) => \{\n\t\tif \(touch\.saving\) return;\n\t\tagent\.personInput\("nav"\);\n\t\tpress\(\);/);
});

test("power: Lock screen sends KEYCODE_SLEEP; then the power key, a touch or a key on the screen first sends KEYCODE_WAKEUP", async () => {
	const sent: string[] = [];
	const display = screenLock((k) => { sent.push(k); });
	assert.equal(display.wake(), false, "an awake screen gets no wake");
	display.lock();
	assert.equal(display.wake(), true);
	assert.equal(display.wake(), false, "once");
	await display.awake();
	assert.deepEqual(sent, ["KEYCODE_SLEEP", "KEYCODE_WAKEUP"]);
	const p = page();
	// One screen state for the page, beside `touch`: the machine the screen's input goes to gets the keys, each within
	// SCREEN_KEY_MS, and the saves read it too.
	assert.equal(SCREEN_KEY_MS, 20000);
	assert.match(p, /^const display = screenLock\(\(k\) => inputVm && execWithin\(inputVm, SCREEN_KEY_MS, "input", \["keyevent", k\]\)\);$/m);
	assert.ok(!slice(p, "function inputs(vm: KernelHandle) {", "\n}\n").includes("screenLock("), "inputs() keeps no screen state of its own");
	// The key wakes a screen that is off, else it opens or closes its menu; Lock screen turns it off.
	assert.match(p, /const power = nav\(\(\) => \{\n\t\tif \(!display\.wake\(\)\) uiPower\(!androidUi\.get\(\)\.bench\.power\);\n\t\}\);/);
	assert.match(p, /\$\("power-lock"\)\.onclick = nav\(display\.lock\);/);
	// A press on the screen (a finger or a right click) and a key's press wake it before they go on.
	assert.match(p, /if \(touch\.saving\) return;\n\t\tdisplay\.wake\(\);\n\t\tif \(e\.pointerType === "mouse" && e\.button === 2\)/);
	assert.match(p, /if \(down\) \{\n\t\t\tagent\.personInput\("key"\);\n\t\t\tdisplay\.wake\(\);\n\t\t\}\n\t\tfor \(const \[c, d\] of keyEvents/);
});

test("power: every save wakes a screen Lock screen turned off first and waits for the wake; the keys go out one after another", async () => {
	const sent: string[] = [];
	const ends: Array<() => void> = [];
	const display = screenLock((k) => { sent.push(k); return new Promise<void>((r) => ends.push(r)); });
	const tick = () => new Promise((r) => setTimeout(r, 0));
	let woke = false;
	await display.awake();
	assert.deepEqual(sent, [], "an awake screen gets no key");
	display.lock();
	await tick();
	assert.deepEqual(sent, ["KEYCODE_SLEEP"]);
	const waking = display.awake().then(() => { woke = true; });
	await tick();
	assert.deepEqual(sent, ["KEYCODE_SLEEP"], "the wake waits for the sleep's end");
	ends.shift()!();
	await tick();
	assert.deepEqual(sent, ["KEYCODE_SLEEP", "KEYCODE_WAKEUP"]);
	assert.equal(woke, false, "awake() waits for the wake's end");
	ends.shift()!();
	await waking;
	assert.equal(display.wake(), false, "the screen counts as on again");
	// A wake already on its way (a touch's) is waited for too.
	display.lock();
	await tick();
	ends.shift()!();
	display.wake();
	woke = false;
	const after = display.awake().then(() => { woke = true; });
	await tick();
	assert.equal(woke, false, "the touch's wake still runs");
	ends.shift()!();
	await after;
	assert.deepEqual(sent.slice(2), ["KEYCODE_SLEEP", "KEYCODE_WAKEUP"], "one wake, the touch's");
	// A key that fails (no answer within its time) ends the wait too.
	const mute = screenLock(() => Promise.reject(new Error("no answer within 20 s")));
	mute.lock();
	await mute.awake();
	// android.ts: Save snapshot, and run (Save my phone and the status bar's, Download, Share, a copy, the switch's
	// save), wake the screen once no new press can reach Android, and before the save's first wait.
	const p = page();
	const order = (body: string, steps: string[]) => {
		const at = steps.map((x) => body.indexOf(x));
		assert.ok(at.every((i, n) => i >= 0 && (n === 0 || i > at[n - 1]!)), `${steps.join(" < ")}: ${at.join(" ")}`);
	};
	order(slice(p, "button.onclick = async () => {", "saveGpuSnapshot("), ["touch.saving = true;", "await display.awake();", "await waitForTweaks();"]);
	const run = slice(p, "const run = async (kind: SaveKind", "await savePhone(");
	order(run, ["const blocked = blockedNow();", "phoneSaving = touch.saving = true;", "try {", "await display.awake();", 'if (kind === "copy") {', "await waitForTweaks();"]);
	assert.equal(p.split("await display.awake();").length - 1, 2, "the two saves, nothing else");
	assert.equal(p.split("await savePhone(").length - 1, 2, "run's two saves (a copy's, the browser's)");
	assert.equal(p.split("saveGpuSnapshot(").length - 1, 1, "Save snapshot's");
});

test("power: a restored phone gets Android's wake key once touchable, on the page's keyboard with no command; a fresh boot gets none", () => {
	assert.equal(KEY_WAKEUP, 143, "Linux's KEY_WAKEUP, which Android's Generic.kl makes KEYCODE_WAKEUP");
	const p = page();
	// The restore's block hooks it on the touchable mark: nothing before it, so nothing on the time to touch.
	assert.match(p, /\tif \(from\) \{\s*onTouchable\.push\(\(\) => \{\n\t\t\tmark\("wake_key"\);\n\t\t\tkeyTap\(KEY_WAKEUP\);\n\t\t\}\);\n\t\tconst start = screenSample\(vm\);/);
	assert.match(p, /if \(marks\.touchable === undefined && vm\.evdev\?\.tabletOpen\) \{\n\t\t\tmark\("touchable"\);[^}]*status\("touchable", [^\n]*\n\t\t\tfor \(const f of onTouchable\.splice\(0\)\) f\(\);\n\t\t\}/);
	assert.equal(p.split("onTouchable.push(").length - 1, 1, "the restore's wake is the one hook");
	assert.equal(p.split("keyTap(KEY_WAKEUP)").length - 1, 1);
	// A key of the page's keyboard (kwinput's evdev), pressed and released: no `input` exec for it.
	assert.match(p, /const keyTap = \(code: number\) => \{\n\tinputVm\?\.evdev\?\.key\(code, true\);\n\tsetTimeout\(\(\) => inputVm\?\.evdev\?\.key\(code, false\), 60\);\n\};/);
	assert.ok(!p.includes("KEYCODE_WAKEUP"), "the page names no wake command; Lock screen's is screenLock's");
});

/** The page after a Turn off: the phone's session ended, with no error, on a person's phone. */
const endedPage = (patch: Partial<ReturnType<typeof androidUi.get>> = {}) => {
	androidUi.set({ ...running(), runningSince: null, ended: true, error: null, agent: { ...androidUi.get().agent, phones: {} }, savedPhone: null, unreadableSave: null, toast: null, ...patch });
};
const load = async (name: string, fn: string) => (await loadTsx(new URL(`../src/components/android/${name}`, import.meta.url)))[fn] as () => null;
const texts = (node: unknown): string => Array.isArray(node) ? node.map(texts).join("") : typeof node === "string" ? node
	: node && typeof node === "object" ? texts((node as { props: { children?: unknown } }).props.children) : "";
const buttons = (out: unknown) => findAll(out as never, (e) => e.type === "button");

test("turn on: after the end a Turn on button stands in the phone's place with Restart's note; not beside an error, on an AI's phone or while running", async (t) => {
	const TurnOn = await load("TurnOn.tsx", "TurnOn");
	t.after(() => endedPage({ ended: false }));
	const draw = () => {
		const run = runHooks(TurnOn, {});
		const out = run.render();
		run.unmount();
		return out;
	};
	endedPage();
	uiEnded();
	for (const [hasSave, patch] of [[false, { savedPhone: null }], [true, { savedPhone: {} as never }], [true, { unreadableSave: {} as never }]] as const) {
		androidUi.set({ savedPhone: null, unreadableSave: null, ...patch });
		const out = draw();
		assert.equal(buttons(out).length, 1);
		assert.equal(texts(buttons(out)[0]), TURN_ON_LABEL);
		assert.ok(texts(out).includes(restartNote(hasSave)), String(hasSave));
	}
	assert.equal(TURN_ON_LABEL, "Turn on");
	endedPage();
	uiError("Android did not start", "made-up reason");
	assert.equal(turnOnShown(androidUi.get()), false);
	assert.equal(draw(), null, "an error notice has its own words");
	endedPage({ agent: { ...androidUi.get().agent, phones: { [androidUi.get().agent.phone]: { by: "agent" } as never } } });
	assert.equal(draw(), null, "a phone the AI opened shows its end note");
	endedPage({ ended: false, runningSince: 1 });
	assert.equal(draw(), null, "while running");
	// Drawn on the screen, inside #left; with the touch height on a coarse pointer and a ring that shows on its dark fill.
	assert.match(part("Phone.tsx"), /<TurnOn \/>\n\t+<\/div>/);
	const css = src("../src/android.css");
	assert.match(css, /\.turn-on \{[^}]*--ink: #ededed;/);
	assert.match(css, /@media \(pointer: coarse\) \{ \.turn-on \.btn \{ height: var\(--hit\);/);
});

test("turn on: the power key stays after the end, is named Turn on and opens no menu", async (t) => {
	const PowerKey = await load("PowerKey.tsx", "PowerKey");
	const g = globalThis as { document?: unknown };
	g.document = { activeElement: null, addEventListener() {}, removeEventListener() {} };
	t.after(() => { delete g.document; uiPower(false); endedPage({ ended: false }); });
	const run = runHooks(PowerKey, {});
	endedPage({ ended: false, runningSince: 1 });
	uiPower(true);
	let out = run.render();
	let key = byId(out, "row-power");
	assert.deepEqual([texts(key), key.props["aria-haspopup"], key.props["aria-expanded"]], [POWER_LABEL, "menu", true], "running: its menu");
	// The session ends with the menu open.
	uiEnded();
	out = run.render();
	key = byId(out, "row-power");
	assert.equal(texts(key), TURN_ON_LABEL);
	assert.deepEqual([key.props["aria-haspopup"], key.props["aria-expanded"], key.props["aria-controls"], key.props.hidden, key.props.onClick], [undefined, undefined, undefined, false, undefined]);
	assert.equal(byId(out, "power-menu").props.hidden, true);
	run.unmount();
	// android.ts owns the key's click: once ended it is the button's action, before nav (which a Save keeps closed).
	assert.match(page(), /\$\("row-power"\)\.onclick = \(\) => \(turnOnShown\(androidUi\.get\(\)\) \? turnOn\(\) : power\(\)\);/);
	assert.match(part("TurnOn.tsx"), /onClick=\{turnOn\}/);
});

test("turn on: an ended phone the AI opened shows no power key and no Turn on", async (t) => {
	const PowerKey = await load("PowerKey.tsx", "PowerKey"), TurnOn = await load("TurnOn.tsx", "TurnOn");
	const g = globalThis as { document?: unknown };
	g.document = { activeElement: null, addEventListener() {}, removeEventListener() {} };
	t.after(() => { delete g.document; uiPower(false); endedPage({ ended: false }); });
	const agent = { ...androidUi.get().agent, phones: { [androidUi.get().agent.phone]: { by: "agent" } as never } };
	// Running, the AI's phone has the key and its menu; it ends with the menu open.
	endedPage({ ended: false, runningSince: 1, agent });
	const css = src("../src/bench.css");
	const rule = /#android \.b-nav-div:has\(\+ \.b-power > ([^)]+)\) \{ display: none; \}/.exec(css)?.[1] ?? "";
	/** Whether the rule that hides the divider matches a child of .b-power as drawn: its classes, ids and [hidden]. */
	const dividerGone = (out: unknown) => findAll(out as never, (e) => e.props.className === "b-power").flatMap((box) => [box.props.children].flat())
		.some((child) => {
			const p = (child as { props: { id?: string; className?: string; hidden?: boolean } }).props;
			return rule.match(/[#.][\w-]+|\[hidden\]/g)!.every((s) => (s === "[hidden]" ? !!p.hidden : s[0] === "#" ? p.id === s.slice(1) : !!p.className?.split(" ").includes(s.slice(1))));
		});
	const key = runHooks(PowerKey, {});
	let drawn = key.render();
	assert.deepEqual([byId(drawn, "row-power").props.hidden, byId(drawn, "power-menu").props.hidden, dividerGone(drawn)], [false, true, false], "the key shows, its menu closed: the divider stays");
	uiPower(true);
	drawn = key.render();
	assert.equal(dividerGone(drawn), false, "the menu open");
	uiEnded();
	const out = key.render();
	assert.equal(byId(out, "row-power").props.hidden, true);
	assert.equal(byId(out, "power-menu").props.hidden, true);
	assert.equal(texts(byId(out, "row-power")), POWER_LABEL);
	assert.equal(dividerGone(out), true, "the divider before a hidden key goes with it");
	key.unmount();
	assert.equal(turnOnShown(androidUi.get()), false);
	const button = runHooks(TurnOn, {});
	assert.equal(button.render(), null);
	button.unmount();
	assert.equal(rule, ".b-nav-key[hidden]");
	assert.doesNotMatch(css, /\.b-nav-div[^{}]*> \[hidden\]/);
});

test("turn on: the press does Restart's yes; a running save holds it", (t) => {
	const g = globalThis as { location?: unknown; sessionStorage?: unknown; localStorage?: unknown };
	let reloads = 0;
	const stored: string[] = [];
	g.location = { reload: () => { reloads++; } };
	g.sessionStorage = { setItem: (_k: string, v: string) => { stored.push(v); } };
	g.localStorage = { removeItem() {} };
	t.after(() => { delete g.location; delete g.sessionStorage; delete g.localStorage; endedPage({ ended: false }); });
	endedPage({ ended: true, saving: true });
	turnOn();
	assert.deepEqual([reloads, androidUi.get().toast?.msg], [0, SAVE_HOLDS]);
	endedPage({ ended: true });
	turnOn();
	assert.deepEqual([reloads, stored], [1, ["restart"]]);
	assert.match(part("RestartQuestion.tsx"), /else reloadWith\("restart"\);/);
});
