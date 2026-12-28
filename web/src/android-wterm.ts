// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The root terminal's screen on a wide page: a wterm (@wterm/dom) in the panel's #term-host (TermPanel.tsx), which the
// session (android-term.ts termSession) writes a pty's output into and asks for its size (TermSink). The only module of
// the page that imports wterm and its stylesheet; android.ts loads it with import() on the first wide open, so the
// landing and a phone page that never opens the terminal load none of it. One at a time: a new one disposes the last.
// - Typing goes to the session (termApi: input, typed, so a latched Ctrl takes it), wterm's raw bytes (mouse reports)
//   as they are; on Apple devices Ctrl-C drops a selection first, so it interrupts.
// - It follows the store's termShown: shown, it paints, fits the panel and tells the session its size, and takes the
//   focus where the pointer is fine (a touch device's keyboard rises only from a tap); hidden (visibility: the panel
//   keeps its size and its grid), its painting pauses, its output still parsed, and it gives up the focus. Its size
//   reaches the session only while it shows.
// - 12 px text on 14 px rows. The colours are android.css's (#term-panel .wterm): the page theme's palette.
// Adapted from the desktop's terminals (wterms.ts setTermFont, ctrlCInterrupts and pixels, bottom.ts trackBottom's
// order): the android page does not import wterms.ts, which pulls in the desktop.
import "@wterm/dom/src/terminal.css";
import { WTerm } from "@wterm/dom";
import type { TermSink } from "./android-term.ts";
import { androidUi, termApi, termShown, type AndroidUi } from "./android-ui.ts";
import { trackBottom } from "./bottom.ts";
import { isApple } from "./core/commands.ts";

/** The font and the row: wterm takes the row height from --term-row-height, not from the font, so both are set. */
const FONT_PX = 12, ROW_PX = 14;
/** The history kept above the screen, as the desktop's terminals keep. */
const SCROLLBACK = 5000;

/** wterms.ts setTermFont at this page's size: init() measures a row and writes it, so it is set again after. */
function setFont(el: HTMLElement) {
	el.style.setProperty("--term-font-size", `${FONT_PX}px`);
	el.style.setProperty("--term-row-height", `${ROW_PX}px`);
}

/** The panel shows (TermPanel.tsx): the terminal is on, on a wide page, while the phone runs. */
const showing = (s: AndroidUi) => termShown(s) && s.layout === "wide" && s.phase === "phone";
/** A mouse or a trackpad: the terminal takes the focus itself (elsewhere a tap gives it, and raises the keyboard). */
const finePointer = () => matchMedia("(pointer: fine)").matches;
/** Drops the focus if it is inside `el`. */
const blurIn = (el: HTMLElement) => { if (el.contains(document.activeElement)) (document.activeElement as HTMLElement).blur(); };

/** The one that is mounted, so the next mount disposes it. */
let live: TermSink | null = null;

/**
 * A wterm in `host` for the session: a div.term-pty (any earlier one disposed), resolved once wterm's parser runs.
 * Rejects when wterm cannot start (the session says why).
 */
export async function mountTerm(host: HTMLElement): Promise<TermSink> {
	live?.dispose();
	for (const old of host.querySelectorAll(":scope > .term-pty")) old.remove();
	const el = document.createElement("div");
	el.className = "term-pty";
	setFont(el);
	host.append(el);
	let shown = showing(androidUi.get());
	let gone = false;
	const pixels = () => {
		const cell = parseFloat(el.style.getPropertyValue("--term-cell-width")) || 0;
		const row = parseFloat(el.style.getPropertyValue("--term-row-height")) || 0;
		return { x: Math.min(0xffff, Math.round(term.cols * cell)), y: Math.min(0xffff, Math.round(term.rows * row)) };
	};
	const tellSize = () => {
		const px = pixels();
		termApi()?.resize(term.cols, term.rows, px.x, px.y);
	};
	// Before wterm, so its ResizeObserver runs first (bottom.ts): a panel the keyboard shortens keeps its last line.
	const bottom = trackBottom(el);
	const term = new WTerm(el, {
		scrollbackLines: SCROLLBACK,
		cursorBlink: true,
		renderingPaused: !shown,
		onData: (d) => termApi()?.input(d, true),
		onBinary: (d) => termApi()?.input(d),
		onResize: () => { if (shown) tellSize(); },
	});
	// wterms.ts ctrlCInterrupts' rule: on Apple devices Ctrl-C is never copy (⌘C is), but wterm leaves it to the
	// browser while text is selected; drop the selection first, so it sends ^C.
	if (isApple()) {
		el.addEventListener("keydown", (e) => {
			if (!e.ctrlKey || e.shiftKey || e.altKey || e.metaKey || e.isComposing || e.key.toLowerCase() !== "c") return;
			term.clearSelection();
			const sel = getSelection();
			if (sel?.toString()) sel.removeAllRanges();
		}, true);
	}

	/** The panel showed or went: paint, fit and tell the session its size, or pause and let go of the focus. */
	const follow = () => {
		term.setRenderingPaused(!shown);
		if (!shown) return blurIn(el);
		const { cols, rows } = term;
		term.fit();
		// fit() sends a new size (onResize); one that changed while it was hidden was not sent: send it now.
		if (term.cols === cols && term.rows === rows) tellSize();
		// The panel is inert until React draws it shown: the focus waits for the next frame.
		if (finePointer()) requestAnimationFrame(() => { if (!gone && shown) term.focus(); });
	};
	let started = false;
	const unsubscribe = androidUi.subscribe(() => {
		const now = showing(androidUi.get());
		if (now === shown) return;
		shown = now;
		if (started) follow();
		else term.setRenderingPaused(!shown);
	});
	const sink: TermSink = {
		write(d) { if (!gone) term.write(d); },
		size() {
			const px = pixels();
			return { cols: term.cols, rows: term.rows, xpixel: px.x, ypixel: px.y };
		},
		appCursor: () => !gone && !!term.bridge?.cursorKeysApp(),
		focus() { if (!gone) term.focus(); },
		dispose() {
			if (gone) return;
			gone = true;
			unsubscribe();
			term.destroy();
			bottom.dispose();
			el.remove();
			if (live === sink) live = null;
		},
	};
	live = sink;
	try {
		await term.init();
	} catch (e) {
		sink.dispose();
		throw e;
	}
	if (gone) throw new Error("the terminal was closed while it started");
	setFont(el);
	// init() focuses wterm's input: only where the pointer is fine does the terminal keep it (as follow() gives it).
	if (!finePointer()) blurIn(el);
	const ta = el.querySelector("textarea");
	ta?.setAttribute("enterkeyhint", "enter");
	ta?.setAttribute("autocapitalize", "off");
	ta?.setAttribute("autocorrect", "off");
	// Laid out even while hidden, so the spawn takes the panel's size.
	term.fit();
	started = true;
	follow();
	return sink;
}
