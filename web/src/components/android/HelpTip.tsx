// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The page's own hover box for the tiles' help (style B: a dark box with an arrow). Any element with data-help="text"
// shows it: a mouse or pen resting on it for 400 ms, or keyboard focus at once; never on touch. One box for the page,
// rendered into document.body with position: fixed, so the popover's and the sheet's overflow cannot clip it. It hides
// on leaving, a press anywhere, Esc, a scroll or a resize; while shown the element is described by it (#android-help-tip).
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { helpPlace } from "../../help-tip.ts";

const DELAY = 400;
const helpOf = (t: EventTarget | null): HTMLElement | null => (t instanceof Element ? t.closest<HTMLElement>("[data-help]") : null);

export function HelpTip() {
	const [shown, setShown] = useState<{ el: HTMLElement; text: string } | null>(null);
	const [at, setAt] = useState<{ x: number; y: number; side: "top" | "bottom"; arrowX: number } | null>(null);
	const box = useRef<HTMLDivElement>(null);
	useEffect(() => {
		let timer = 0;
		let current: HTMLElement | null = null;
		const hide = () => {
			clearTimeout(timer);
			current?.removeAttribute("aria-describedby");
			current = null;
			setShown(null);
			setAt(null);
		};
		const show = (el: HTMLElement) => {
			hide();
			if (!el.dataset.help) return;
			current = el;
			el.setAttribute("aria-describedby", "android-help-tip");
			setShown({ el, text: el.dataset.help });
		};
		const touch = () => matchMedia("(hover: none)").matches;
		const over = (e: PointerEvent) => {
			const el = helpOf(e.target);
			if (!el || el === current || e.pointerType === "touch" || touch()) return;
			if (e.pointerType !== "mouse" && e.pointerType !== "pen") return;
			hide();
			timer = window.setTimeout(() => show(el), DELAY);
		};
		const out = (e: PointerEvent) => {
			const el = helpOf(e.target);
			if (el && !el.contains(e.relatedTarget as Node | null)) hide();
		};
		const focus = (e: FocusEvent) => {
			const el = helpOf(e.target);
			if (el && !touch() && el.matches(":focus-visible")) show(el);
		};
		const blur = (e: FocusEvent) => { if (helpOf(e.target)) hide(); };
		const key = (e: KeyboardEvent) => { if (e.key === "Escape") hide(); };
		const on: Array<[string, EventListener, boolean?]> = [
			["pointerover", over as EventListener], ["pointerout", out as EventListener], ["focusin", focus as EventListener],
			["focusout", blur as EventListener], ["pointerdown", hide], ["keydown", key as EventListener], ["scroll", hide, true], ["resize", hide],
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
