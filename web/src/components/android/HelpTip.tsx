// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The page's own hover box for the tiles' help (style B: a dark box with an arrow). Any element with data-help="text"
// shows it: a mouse or pen resting on it for 400 ms, or keyboard focus at once; never on touch. One box for the page,
// rendered into document.body with position: fixed, so the popover's and the sheet's overflow cannot clip it. It hides
// on leaving, a press anywhere, a click, Esc (and then stays closed on that tile until the pointer or focus has left it);
// a scroll or resize places it again, and a change of its words shows them; while shown the element is described by it
// (#android-help-tip).
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { helpBlocked, helpPlace, helpSpend } from "../../help-tip.ts";

const DELAY = 400;
const helpOf = (t: EventTarget | null): HTMLElement | null => (t instanceof Element ? t.closest<HTMLElement>("[data-help]") : null);

export function HelpTip() {
	const [shown, setShown] = useState<{ el: HTMLElement; text: string } | null>(null);
	const [at, setAt] = useState<{ x: number; y: number; side: "top" | "bottom"; arrowX: number } | null>(null);
	const box = useRef<HTMLDivElement>(null);
	useEffect(() => {
		let timer = 0;
		let frame = 0;
		let current: HTMLElement | null = null;
		let spent: HTMLElement | null = null;
		let last = "";
		// The tile's box and its words: the box follows a change of either (the status bar's state words change as Android comes in).
		const rectOf = (el: HTMLElement) => { const r = el.getBoundingClientRect(); return `${r.left},${r.top},${r.width},${r.height} ${el.dataset.help}`; };
		const usable = (el: HTMLElement) => el.isConnected && el.getClientRects().length > 0;
		const hide = () => {
			clearTimeout(timer);
			cancelAnimationFrame(frame);
			current?.removeAttribute("aria-describedby");
			current = null;
			setShown(null);
			setAt(null);
		};
		// Closes the box and keeps it closed on this tile until the pointer or the focus has left it once.
		const spend = (el: HTMLElement | null) => { spent = helpSpend(spent, "close", el); hide(); };
		// Place again while the tile is there; close when it is gone or hidden.
		const watch = () => {
			if (!current) return;
			const text = current.dataset.help;
			if (!usable(current) || !text) return hide();
			const now = rectOf(current);
			if (now !== last) { last = now; setShown((s) => (s ? { ...s, text } : s)); }
			frame = requestAnimationFrame(watch);
		};
		const show = (el: HTMLElement) => {
			hide();
			if (!el.dataset.help || !usable(el)) return;
			current = el;
			last = rectOf(el);
			el.setAttribute("aria-describedby", "android-help-tip");
			setShown({ el, text: el.dataset.help });
			frame = requestAnimationFrame(watch);
		};
		const touch = () => matchMedia("(hover: none)").matches;
		const over = (e: PointerEvent) => {
			const el = helpOf(e.target);
			if (!el || el === current || helpBlocked(spent, el) || e.pointerType === "touch" || touch()) return;
			if (e.pointerType !== "mouse" && e.pointerType !== "pen") return;
			hide();
			timer = window.setTimeout(() => show(el), DELAY);
		};
		const out = (e: PointerEvent) => {
			const el = helpOf(e.target);
			if (el && !el.contains(e.relatedTarget as Node | null)) { spent = helpSpend(spent, "leave", el); hide(); }
		};
		const focus = (e: FocusEvent) => {
			const el = helpOf(e.target);
			if (el && !helpBlocked(spent, el) && !touch() && el.matches(":focus-visible")) show(el);
		};
		const blur = (e: FocusEvent) => {
			const el = helpOf(e.target);
			if (el) { spent = helpSpend(spent, "leave", el); hide(); }
		};
		// A press or a click (a keyboard Enter or Space sends click only) on a tile closes its box for good.
		const press = (e: Event) => spend(helpOf(e.target));
		// Esc that closes a box does not also close the popover.
		const key = (e: KeyboardEvent) => {
			if (e.key !== "Escape" || !current) return;
			spend(current);
			e.preventDefault();
			e.stopPropagation();
		};
		const move = () => {
			if (current) setShown((s) => (s ? { ...s } : s));
			else clearTimeout(timer);
		};
		const on: Array<[string, EventListener, boolean?]> = [
			["pointerover", over as EventListener], ["pointerout", out as EventListener], ["focusin", focus as EventListener],
			["focusout", blur as EventListener], ["pointerdown", press, true], ["click", press, true], ["keydown", key as EventListener, true],
			["scroll", move, true], ["resize", move],
		];
		for (const [n, f, c] of on) window.addEventListener(n, f, c);
		return () => {
			for (const [n, f, c] of on) window.removeEventListener(n, f, c);
			hide();
		};
	}, []);
	// Placed from the measured box before the first paint of it.
	useLayoutEffect(() => {
		if (!shown || !box.current) return;
		const r = shown.el.getBoundingClientRect();
		setAt(helpPlace(r, { width: box.current.offsetWidth, height: box.current.offsetHeight }, { width: innerWidth, height: innerHeight }));
	}, [shown]);
	return createPortal(
		<div id="android-help-tip" ref={box} role="tooltip" className="android-help-tip" hidden={!shown} data-side={at?.side} data-placed={at ? "" : undefined}
			style={at ? { left: at.x, top: at.y, "--arrow": `${at.arrowX}px` } as React.CSSProperties : undefined}>{shown?.text}</div>,
		document.body,
	);
}
