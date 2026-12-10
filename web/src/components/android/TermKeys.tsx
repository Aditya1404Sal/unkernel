// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The terminal panel's key bar (TermPanel.tsx), always shown while a shell runs: Esc, Tab, a latching Ctrl, ^C, the
// arrows and four symbols (android-term.ts TERM_KEYS, in groups), labelled and named from the copy. A press goes to the
// session (termApi().key: the bytes, a latched Ctrl, the cursor mode). The bar scrolls sideways when the column is
// narrow. Adapted from the desktop's key bar (components/Keys.tsx), which the android page does not import (it pulls in
// the desktop's store and keys).
import { useRef, type MouseEvent, type TouchEvent } from "react";
import { TERM_KEYS } from "../../android-term.ts";
import { termApi, useAndroidUi } from "../../android-ui.ts";
import { TERM_KEY_LABELS, TERM_KEY_NAMES, TERM_KEYS_LABEL, type TermKey } from "../../wasmdroid-text.ts";

/** Keys whose label is a word (the rest are glyphs, in the mono font). */
const WORDS: ReadonlySet<TermKey> = new Set(["esc", "tab", "ctrl", "^c"]);
const keyOf = (e: { target: EventTarget }) => ((e.target as Element | null)?.closest?.("button")?.getAttribute("data-key") ?? null) as TermKey | null;
const press = (k: TermKey | null) => { if (k) termApi()?.key(k); };

export function TermKeys() {
	const ctrl = useAndroidUi((s) => s.term.ctrl);
	// Keys.tsx's rule: the focus (and so a phone's keyboard) stays in the terminal. A mouse press is cancelled at
	// mousedown; a tap is handled at touchend, whose cancellation stops the tap's focus change and click. A touch that
	// moved more than 10 px scrolled the bar.
	const touch0 = useRef<{ x: number; y: number } | null>(null);
	return (
		<nav
			className="term-keys" aria-label={TERM_KEYS_LABEL}
			onMouseDown={(e: MouseEvent) => { if (keyOf(e)) e.preventDefault(); }}
			onTouchStart={(e: TouchEvent) => { touch0.current = e.touches.length === 1 ? { x: e.touches[0]!.clientX, y: e.touches[0]!.clientY } : null; }}
			onTouchEnd={(e: TouchEvent) => {
				const k = keyOf(e), t = e.changedTouches[0], t0 = touch0.current;
				if (!k || !t0 || !t || Math.abs(t.clientX - t0.x) > 10 || Math.abs(t.clientY - t0.y) > 10) return;
				touch0.current = null;
				if (e.cancelable) e.preventDefault();
				press(k);
			}}
			onClick={(e) => press(keyOf(e))}
		>
			{TERM_KEYS.map((k, i) => k === "gap"
				? <span key={`gap-${i}`} className="term-keys-gap" aria-hidden="true" />
				: (
					<button
						key={k} type="button" className="term-key" data-key={k} data-word={WORDS.has(k) ? "" : undefined}
						aria-label={TERM_KEY_NAMES[k]} title={TERM_KEY_NAMES[k]} aria-pressed={k === "ctrl" ? ctrl : undefined}
					>{TERM_KEY_LABELS[k]}</button>
				))}
		</nav>
	);
}
