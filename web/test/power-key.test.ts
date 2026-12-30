// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The key pill's power key (PowerKey.tsx): its place, its menu (powerItems, menuKey), Restart's question, the one
// #row-off, and android.ts's wiring: the person's act, Lock screen's sleep and the wake after it (screenLock).
//
//   node --test web/test/power-key.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { menuKey } from "../src/android-focus.ts";
import { KEY_WAKEUP, SCREEN_KEY_MS, screenLock } from "../src/android-input.ts";
import { androidUi, askRestart, powerItems, uiPower } from "../src/android-ui.ts";
import { LOCK_SCREEN_LABEL, POWER_LABEL, RESTART_LABEL, TURN_OFF_LABEL } from "../src/wasmdroid-text.ts";
import { loadTsx } from "./load-tsx.ts";
import { byId, find, runHooks } from "./run-hooks.ts";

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

test("power: the key is the pill's last key, after a divider, and shows only while Android runs", () => {
	const stage = part("Stage.tsx"), nav = slice(stage, '<nav className="b-nav"', "</nav>");
	const keys = [...nav.matchAll(/<button id="([\w-]+)"|<i className="(b-nav-div)"|<(PowerKey) \/>/g)].map((m) => m[1] ?? m[2] ?? m[3]);
	assert.deepEqual(keys, ["row-back", "row-home", "row-apps", "b-nav-div", "PowerKey"]);
	assert.match(nav, /<i className="b-nav-div" aria-hidden="true" \/>/);
	// A key of the pill, as Back, Home and Apps: before Start the pill keeps its room, hidden and inert.
	assert.match(part("PowerKey.tsx"), /<button ref=\{keyRef\} id="row-power" type="button" className="b-nav-key" aria-haspopup="menu" aria-expanded=\{open\} aria-controls="power-menu"/);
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
	assert.match(part("ThisPhone.tsx"), /<button id="restart" type="button" className="b-link" title=\{note\} onClick=\{askRestart\}>/);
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
	for (const id of ["row-back", "row-power", "power-lock"]) assert.match(p, new RegExp(`\\$\\("${id}"\\)\\.onclick = nav\\(`), id);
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
	assert.match(p, /\$\("row-power"\)\.onclick = nav\(\(\) => \{\n\t\tif \(!display\.wake\(\)\) uiPower\(!androidUi\.get\(\)\.bench\.power\);\n\t\}\);/);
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
