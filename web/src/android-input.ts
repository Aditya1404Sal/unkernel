// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The android page's touch input: the page's screen is Android's touchscreen, kwinput's tablet booted with
// kwinput.touch=1 (BTN_TOUCH and INPUT_PROP_DIRECT; the host's BTN_LEFT on it is the finger). A press, a drag and a
// release of the mouse's main button, a finger or a pen are one finger down, moving and up, as on a phone; a right
// click is Back; the wheel is a wheel step, which the page sends as a short swipe at the pointer (wheelSwipe): a step
// of the relative mouse's wheel (REL_WHEEL) scrolls too, but Android then shows its mouse pointer and scrolls what is
// under that pointer, not under the visitor's. touchActions() and wheelSwipe() are the rules, and TouchScreen the finger
// that follows them, without a DOM; android.ts feeds it the screen's Pointer Events. screenLock(): Lock screen's wake,
// which a save waits for.

/** A pointer event on the screen; x and y are 0..1 from its left and top edges (outside it while captured). */
export interface TouchInput {
	kind: "down" | "move" | "up" | "cancel" | "wheel" | "context";
	x: number;
	y: number;
	/** The wheel's DOM deltaY in pixels (positive: towards the user). */
	deltaY?: number;
}

/** The wheel's pixels a step: one notch of a mouse wheel in Chrome; a trackpad's few pixels are that share of one. */
export const WHEEL_PIXELS = 100;

/**
 * What to send: the finger's position on the screen (0..1, InputHost.moveTo()), the finger down or up
 * (InputHost.tabletButton(BTN_LEFT, down)), wheel steps (positive: up, as REL_WHEEL; a share of a step for a
 * trackpad), or a key tap.
 */
export type TouchAction = { tablet: [number, number] } | { finger: boolean } | { wheel: number } | { key: "BACK" };

const clamp = (v: number) => Math.min(1, Math.max(0, v));

/**
 * The actions for one event, given whether a finger is down (the page's state: a `finger` action changes it). One
 * finger only: a press while one is down moves it. A move without a finger is nothing (a touchscreen has no hover),
 * and a held finger stays on the screen's edge while the pointer is past it. A release, wherever it is, and a
 * cancel lift a held finger. A right click is Back and the wheel deltaY / WHEEL_PIXELS steps, whatever the finger does.
 */
export function touchActions(ev: TouchInput, state: { fingerDown: boolean }): TouchAction[] {
	const at: TouchAction = { tablet: [clamp(ev.x), clamp(ev.y)] };
	switch (ev.kind) {
		case "down":
			return state.fingerDown ? [at] : [at, { finger: true }];
		case "move":
			return state.fingerDown ? [at] : [];
		case "up":
		case "cancel":
			return state.fingerDown ? [{ finger: false }] : [];
		case "wheel":
			return ev.deltaY ? [{ wheel: -ev.deltaY / WHEEL_PIXELS }] : [];
		case "context":
			return [{ key: "BACK" }];
	}
}

/** A wheel step's drag, as a share of the screen's height: Android scrolls 64 dp a wheel step, 128 px at 320 dpi. */
export const WHEEL_SWIPE = 0.1;
/** A swipe stays this far from the screen's edges (the status and navigation bars, the edge gestures). */
export const SWIPE_MARGIN = 0.12;
/**
 * A swipe's moves, SWIPE_MOVE_MS apart, then the finger still for SWIPE_HOLD_MS before the lift: Android takes a
 * pointer still for 40 ms as stopped, so the list moves by the drag and does not fling.
 */
export const SWIPE_MOVES = 4, SWIPE_MOVE_MS = 16, SWIPE_HOLD_MS = 80;
/** Wheel steps one swipe takes at most, and at least: a shorter drag would be within Android's touch slop, a tap. */
export const SWIPE_MAX_STEPS = 3, SWIPE_MIN_STEPS = 0.25;

/**
 * `steps` wheel steps (positive: up, as touchActions' `wheel`) at (x, y) as a timed swipe: the finger down there, then
 * SWIPE_MOVES moves that drag the content the wheel's way (up: the finger goes down), WHEEL_SWIPE of the screen's
 * height a step, still for SWIPE_HOLD_MS, then up. The start moves inward so that the whole drag stays inside
 * SWIPE_MARGIN; at most SWIPE_MAX_STEPS steps, and nothing for less than SWIPE_MIN_STEPS (the page adds those up).
 */
export function wheelSwipe(x: number, y: number, steps: number): Array<{ ms: number; action: TouchAction }> {
	if (!(Math.abs(steps) >= SWIPE_MIN_STEPS)) return [];
	const n = Math.max(-SWIPE_MAX_STEPS, Math.min(SWIPE_MAX_STEPS, steps));
	const d = n * WHEEL_SWIPE, lo = SWIPE_MARGIN, hi = 1 - SWIPE_MARGIN;
	const x0 = Math.min(hi, Math.max(lo, x));
	const y0 = Math.min(hi - Math.max(0, d), Math.max(lo - Math.min(0, d), y));
	const plan: Array<{ ms: number; action: TouchAction }> = [{ ms: 0, action: { tablet: [x0, y0] } }, { ms: 0, action: { finger: true } }];
	for (let i = 1; i <= SWIPE_MOVES; i++) plan.push({ ms: i * SWIPE_MOVE_MS, action: { tablet: [x0, y0 + (d * i) / SWIPE_MOVES] } });
	plan.push({ ms: SWIPE_MOVES * SWIPE_MOVE_MS + SWIPE_HOLD_MS, action: { finger: false } });
	return plan;
}

/**
 * Where a TouchScreen's finger goes: its position (InputHost.moveTo()), down or up (InputHost.tabletButton(BTN_LEFT,
 * down)), and Back (a key tap).
 */
export interface TouchDevice {
	tablet(x: number, y: number): void;
	finger(down: boolean): void;
	back(): void;
}

/** The timers a TouchScreen's swipes run on: setTimeout and clearTimeout (a test gives its own). */
export interface SwipeTimers {
	set(f: () => void, ms: number): unknown;
	clear(timer: unknown): void;
}

const browserTimers: SwipeTimers = { set: (f, ms) => setTimeout(f, ms), clear: (t) => clearTimeout(t as ReturnType<typeof setTimeout>) };

/** The canvas's box as the page measures it: its border box's place, its border and its content size (CSS px). */
export interface ScreenBox { left: number; top: number; clientLeft: number; clientTop: number; clientWidth: number; clientHeight: number }

/** A pointer's place on the screen's picture, 0..1 across the canvas's content box (the border left out), at any drawn size. */
export const screenPoint = (e: { clientX: number; clientY: number }, b: ScreenBox) => ({
	x: (e.clientX - b.left - b.clientLeft) / Math.max(1, b.clientWidth),
	y: (e.clientY - b.top - b.clientTop) / Math.max(1, b.clientHeight),
});

/**
 * The screen as Android's one finger (android.ts gives it the screen's Pointer Events): each event through
 * touchActions(), and the wheel's steps as swipes at the pointer (wheelSwipe). Steps add up until they make
 * SWIPE_MIN_STEPS; those that come during a swipe wait for its end, and those during a held press are dropped at its
 * release (a release lifts the finger the steps waited on). A press, a lift or end() ends a running swipe with its
 * finger lifted first, so a press is a finger of its own, not a drag of the swipe's. While `saving` (a Save runs)
 * nothing new reaches Android, only the lift of a held finger: the snapshot would keep a press, and its release would
 * reach every restore of it.
 */
export class TouchScreen {
	/** A finger is down: a press's or a swipe's. */
	fingerDown = false;
	/** A Save runs (android.ts sets it, and calls end() at the click). */
	saving = false;
	#pending = 0;
	#at: [number, number] = [0.5, 0.5];
	/** The running swipe's timers, and whether its finger is down. */
	#swipe: unknown[] | null = null;
	#swipeFinger = false;
	readonly device: TouchDevice;
	readonly timers: SwipeTimers;

	constructor(device: TouchDevice, timers: SwipeTimers = browserTimers) {
		this.device = device;
		this.timers = timers;
	}

	/** One event on the screen. */
	input(ev: TouchInput): void {
		const lift = ev.kind === "up" || ev.kind === "cancel";
		// A move while a swipe runs is no press's (a press ends the swipe).
		if ((this.saving && !lift) || (ev.kind === "move" && this.#swipe)) return;
		if (ev.kind === "down" || lift) this.end();
		for (const a of touchActions(ev, this)) {
			if ("wheel" in a) this.#wheel(a.wheel, ev.x, ev.y);
			else this.#send(a);
		}
	}

	/** The running swipe ends, its finger lifted, and the wheel's steps not swiped yet are dropped. */
	end(): void {
		for (const t of this.#swipe ?? []) this.timers.clear(t);
		this.#swipe = null;
		this.#pending = 0;
		if (this.#swipeFinger) {
			this.#swipeFinger = false;
			this.#send({ finger: false });
		}
	}

	#send(a: Exclude<TouchAction, { wheel: number }>): void {
		if ("tablet" in a) this.device.tablet(a.tablet[0], a.tablet[1]);
		else if ("finger" in a) {
			this.fingerDown = a.finger;
			this.device.finger(a.finger);
		} else this.device.back();
	}

	#wheel(steps: number, x: number, y: number): void {
		this.#pending = Math.max(-SWIPE_MAX_STEPS, Math.min(SWIPE_MAX_STEPS, this.#pending + steps));
		this.#at = [x, y];
		this.#next();
	}

	/** The next swipe of the steps added up, unless one runs, a finger is down or a Save runs. */
	#next(): void {
		if (this.#swipe || this.fingerDown || this.saving || Math.abs(this.#pending) < SWIPE_MIN_STEPS) return;
		const plan = wheelSwipe(this.#at[0], this.#at[1], this.#pending);
		const timers: unknown[] = [];
		this.#swipe = timers;
		this.#pending = 0;
		for (const [i, { ms, action }] of plan.entries()) {
			timers.push(this.timers.set(() => {
				if (this.#swipe !== timers) return;
				if ("finger" in action) this.#swipeFinger = action.finger;
				this.#send(action as Exclude<TouchAction, { wheel: number }>);
				if (i < plan.length - 1) return;
				this.#swipe = null;
				this.#next();
			}, ms));
		}
	}
}

/** Linux's KEY_CAPSLOCK. */
export const KEY_CAPSLOCK = 58;
/** Linux's KEY_WAKEUP: Android's Generic.kl makes it KEYCODE_WAKEUP, a wake key an awake phone ignores. */
export const KEY_WAKEUP = 143;

/**
 * Android's key events for one key event of the page, in order: [Linux key code, down]. Android's Caps Lock follows the
 * computer's lock state (`hostCaps`), not the Caps Lock key: Chrome on macOS sends a keydown when it turns on and a keyup
 * when it turns off, while Android toggles on each press. `state.guestCaps` is Android's state as the page set it.
 */
export function keyEvents(code: number, down: boolean, hostCaps: boolean, state: { guestCaps: boolean }): Array<[number, boolean]> {
	const out: Array<[number, boolean]> = [];
	if (hostCaps !== state.guestCaps) {
		out.push([KEY_CAPSLOCK, true], [KEY_CAPSLOCK, false]);
		state.guestCaps = hostCaps;
	}
	if (code !== KEY_CAPSLOCK) out.push([code, down]);
	return out;
}

/** Linux's KEY_LEFTMETA and KEY_RIGHTMETA: ⌘ on a Mac, the Windows key elsewhere. */
const META_KEYS: ReadonlySet<number> = new Set([125, 126]);
/** Linux's Ctrl, Shift and Alt keys, left and right. */
const MODIFIER_KEYS: ReadonlySet<number> = new Set([29, 97, 42, 54, 56, 100]);

/**
 * The page's keys on the phone (android.ts gives it those typed while the screen has the focus), each sent with `send`:
 * the ones still down go up when the screen loses the focus (a card takes it, a press elsewhere), as their keyup then
 * goes elsewhere and Android would repeat them. The finger is not a key: it stays down.
 */
export class ScreenKeys {
	readonly #down = new Set<number>();
	/** Meta pressed but not sent: it goes down just before the next key Android gets but Ctrl, Shift and Alt (⌘C stays a chord). */
	readonly #metaBack = new Set<number>();
	/** The held-back Meta's release is no tap: a page key, Ctrl, Shift or Alt came while it was held. */
	#noTap = false;
	readonly #send: (code: number, down: boolean) => void;
	constructor(send: (code: number, down: boolean) => void) {
		this.#send = send;
	}
	key(code: number, down: boolean): void {
		if (META_KEYS.has(code) && !this.#down.has(code)) {
			if (down) return void this.#metaBack.add(code);
			if (!this.#metaBack.has(code)) return this.#send(code, false);
			// Released alone: one tap (a lone Meta tap is Android's All apps), none after another key in the hold or a blur.
			const tap = !this.#noTap;
			this.#letMetaGo(code);
			if (tap) {
				this.#send(code, true);
				this.#send(code, false);
			}
			return;
		}
		// Ctrl, Shift and Alt leave a held-back Meta back (so ⌘⇧S sends no ⌘); another press, or the release of a key
		// Android has down, takes it down first.
		if (MODIFIER_KEYS.has(code)) {
			if (this.#metaBack.size) this.#noTap = true;
		} else if (down || this.#down.has(code)) {
			for (const m of this.#metaBack) {
				this.#down.add(m);
				this.#send(m, true);
			}
			this.#metaBack.clear();
			this.#noTap = false;
		}
		if (down) this.#down.add(code);
		else this.#down.delete(code);
		this.#send(code, down);
	}
	/**
	 * Whether the page keeps a key event from Android: a page key's press (`page`: commands.ts pageKeyOf), and its
	 * release unless Android has that key down (pressed before ⌘ or Ctrl). A page key's press lets go of every key
	 * Android has down (a Save never starts with Shift or Ctrl held there); a Meta among them is held back again, and
	 * a held-back Meta's release is then no tap.
	 */
	kept(code: number, down: boolean, page: boolean): boolean {
		if (!page) return false;
		if (!down) return !this.#down.has(code);
		for (const c of [...this.#down]) {
			this.#down.delete(c);
			this.#send(c, false);
			if (META_KEYS.has(c)) this.#metaBack.add(c);
		}
		if (this.#metaBack.size) this.#noTap = true;
		return true;
	}
	/** A release alone (while a Save runs no press goes, a held-back Meta's neither): a held-back Meta is let go unsent. */
	release(code: number): void {
		if (this.#metaBack.has(code)) return this.#letMetaGo(code);
		this.#down.delete(code);
		this.#send(code, false);
	}
	blur(): void {
		this.#metaBack.clear();
		this.#noTap = false;
		for (const c of [...this.#down]) this.key(c, false);
	}
	#letMetaGo(code: number): void {
		this.#metaBack.delete(code);
		if (!this.#metaBack.size) this.#noTap = false;
	}
}

/** A key event the page asks Android for (`input keyevent`): the screen off, or on again. */
export type ScreenKey = "KEYCODE_SLEEP" | "KEYCODE_WAKEUP";
/** The longest wait for a screen key's `input` (ms): the program takes seconds on this guest. */
export const SCREEN_KEY_MS = 20000;
/**
 * The power key's Lock screen (lock: Android's screen goes off) and the wake after it: while the screen is off, the
 * next press on the power key, a touch or a key on the screen sends the wake first (wake: true then, once). A save
 * waits for awake(): that wake, and any key still on its way. The keys go out one after another.
 */
export function screenLock(send: (key: ScreenKey) => unknown) {
	let off = false;
	let last: Promise<void> = Promise.resolve();
	const key = (k: ScreenKey) => {
		last = last.then(() => send(k)).then(() => {}, () => {});
	};
	const wake = (): boolean => {
		if (!off) return false;
		off = false;
		key("KEYCODE_WAKEUP");
		return true;
	};
	return {
		lock: () => {
			off = true;
			key("KEYCODE_SLEEP");
		},
		wake,
		awake: async (): Promise<void> => {
			wake();
			await last;
		},
	};
}
