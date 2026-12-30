// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The line console (#term-sheet) on a stacked page: a sheet on the bottom edge with the guard note, the output (a
// log), and a prompt and one input line; Stop while a command runs, New shell once the shell ended or while the session
// is the wide page's (termView). It sits on the on-screen keyboard (useKeyboardInset sets --kb-inset and --vvh on
// #android, which android.css reads). The commands and their output are page state only (term.lines); nothing here
// writes them anywhere else.
import { useEffect, useLayoutEffect, useRef, type FormEvent, type KeyboardEvent } from "react";
import { flushSync } from "react-dom";
import { keyboardInset } from "../../android-term.ts";
import { hideTerm, termApi, termOff, termShown, termView, useAndroidUi, TABBAR_IDS } from "../../android-ui.ts";
import { CLOSE_LABEL, TERM_INPUT_HINT, TERM_INPUT_LABEL, TERM_LABEL, TERM_NEW_LABEL, TERM_NOTE, TERM_STARTING, TERM_STOP_LABEL, termPrompt } from "../../wasmdroid-text.ts";

/** The prompt shows at most this many characters; a longer one loses its start (the working directory's end matters). */
const PROMPT_MAX = 28;
const cutPrompt = (p: string) => (p.length > PROMPT_MAX ? `…${p.slice(1 - PROMPT_MAX)}` : p);

/**
 * While `on`, sets --kb-inset (how far the on-screen keyboard covers the layout viewport, px) and --vvh (the visual
 * viewport's height, px) on #android, at each visualViewport resize and scroll and after a focusout (the keyboard goes
 * a moment later). `on` is "shown, and on the layout that shows it": each caller passes both. Off, the effect stops
 * listening; the two properties go only when the hook's component unmounts or `on` ends (the cleanup).
 */
export function useKeyboardInset(on: boolean): void {
	useEffect(() => {
		if (!on) return;
		const page = document.getElementById("android");
		const vv = window.visualViewport;
		if (!page) return;
		const set = () => {
			page.style.setProperty("--kb-inset", `${keyboardInset(document.documentElement.clientHeight, vv)}px`);
			page.style.setProperty("--vvh", `${Math.round(vv?.height ?? document.documentElement.clientHeight)}px`);
		};
		let later: ReturnType<typeof setTimeout> | undefined;
		const afterFocusOut = () => { clearTimeout(later); later = setTimeout(set, 100); };
		set();
		vv?.addEventListener("resize", set);
		vv?.addEventListener("scroll", set);
		document.addEventListener("focusout", afterFocusOut);
		return () => {
			clearTimeout(later);
			vv?.removeEventListener("resize", set);
			vv?.removeEventListener("scroll", set);
			document.removeEventListener("focusout", afterFocusOut);
			page.style.removeProperty("--kb-inset");
			page.style.removeProperty("--vvh");
		};
	}, [on]);
}

export function TermSheet() {
	const stack = useAndroidUi((s) => s.layout === "stack");
	const term = useAndroidUi((s) => s.term);
	const off = useAndroidUi(termOff);
	const open = useAndroidUi(termShown) && stack;
	useKeyboardInset(open);
	const out = useRef<HTMLDivElement>(null);
	const input = useRef<HTMLInputElement>(null);
	const atBottom = useRef(true);
	// Kept at the bottom while it was there (a reader who scrolled up stays where they are).
	useLayoutEffect(() => {
		const el = out.current;
		if (el && atBottom.current) el.scrollTop = el.scrollHeight;
	}, [term.lines, open]);
	// The input takes the focus when the sheet opens (the opening tap's own task, so a phone raises its keyboard), and
	// again when New shell brings the input back. It stays editable while the shell opens (a read-only field raises no
	// keyboard): Enter does nothing until the shell runs (run() refuses), and the typed line stays.
	const ended = termView(term, "line") === "ended";
	useLayoutEffect(() => {
		if (open && !ended) input.current?.focus();
	}, [open, ended]);
	if (!open) return null;
	const close = () => {
		flushSync(hideTerm);
		document.getElementById(TABBAR_IDS.more)?.focus();
	};
	const onKeyDown = (e: KeyboardEvent) => {
		if (e.key === "Escape") { e.stopPropagation(); close(); }
	};
	const submit = (e: FormEvent) => {
		e.preventDefault();
		const el = input.current!;
		if (termApi()?.run(el.value)) el.value = "";
	};
	const opening = !ended && term.state === "opening";
	// A press on a button keeps the input's focus, so the keyboard stays up.
	const keep = (e: { preventDefault(): void }) => e.preventDefault();
	return (
		<section id="term-sheet" role="region" aria-label={TERM_LABEL} onKeyDown={onKeyDown}>
			<div className="term-head">
				<h2>{TERM_LABEL}</h2>
				<button type="button" className="cc-link" onClick={close}>{CLOSE_LABEL}</button>
			</div>
			<p className="term-note">{TERM_NOTE}</p>
			<div ref={out} className="term-out" role="log" onScroll={(e) => {
				const el = e.currentTarget;
				atBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 8;
			}}>
				{term.lines.map((l) => <div key={l.id} data-kind={l.kind}>{l.text}</div>)}
				{opening && <div data-kind="note">{TERM_STARTING}</div>}
			</div>
			{ended ? (
				<>
					{term.state === "ended" && term.note && <p className="term-end">{term.note}</p>}
					<div className="term-line">
						<button type="button" className="btn btn-sm" disabled={off} onMouseDown={keep} onClick={() => void termApi()?.open("line")}>{TERM_NEW_LABEL}</button>
					</div>
				</>
			) : (
				<form className="term-line" onSubmit={submit}>
					<span className="term-prompt" aria-hidden="true">{cutPrompt(termPrompt(term.cwd))}</span>
					<input ref={input} id="term-input" type="text" aria-label={TERM_INPUT_LABEL} placeholder={TERM_INPUT_HINT}
						enterKeyHint="send" autoCapitalize="off" autoCorrect="off" autoComplete="off" spellCheck={false} />
					{term.running && <button type="button" className="btn btn-sm" onMouseDown={keep} onClick={() => termApi()?.stop()}>{TERM_STOP_LABEL}</button>}
				</form>
			)}
		</section>
	);
}
