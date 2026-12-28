// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The root terminal on a wide page (#term-panel): an overlay of the column, drawn while the phone runs, with the guard
// note, the terminal (#term-host, where android-wterm.ts mounts wterm once a shell starts; the starting line over it
// while it opens), the key bar (TermKeys.tsx) while the shell runs, and once it ended the end's words and New shell.
// Hidden (termShown false), it stays laid out (visibility, inert), so the terminal keeps its size and its grid and the
// shell runs on. Close hides it and gives the focus back to the Terminal tile; Esc goes to the shell (a click on the
// head or the note focuses the panel, tabIndex -1, so the files portal leaves that Esc alone too). On a wide touch
// device it sits on the on-screen keyboard (useKeyboardInset sets --kb-inset, which android.css reads).
import { flushSync } from "react-dom";
import { hideTerm, termApi, termOff, termShown, useAndroidUi } from "../../android-ui.ts";
import { CLOSE_LABEL, TERM_LABEL, TERM_NEW_LABEL, TERM_NOTE, TERM_STARTING } from "../../wasmdroid-text.ts";
import { TermKeys } from "./TermKeys.tsx";
import { useKeyboardInset } from "./TermSheet.tsx";

/** Hides the panel (flushSync: the column under it is inert until then), then focuses the Terminal tile. */
const close = () => {
	flushSync(hideTerm);
	document.getElementById("row-term")?.focus();
};

export function TermPanel() {
	const here = useAndroidUi((s) => s.layout === "wide" && s.phase === "phone");
	const term = useAndroidUi((s) => s.term);
	const off = useAndroidUi(termOff);
	const shown = useAndroidUi(termShown) && here;
	useKeyboardInset(shown);
	if (!here) return null;
	return (
		<section id="term-panel" role="region" aria-label={TERM_LABEL} tabIndex={-1} data-hidden={shown ? undefined : ""} inert={!shown}>
			<div className="term-head">
				<h2>{TERM_LABEL}</h2>
				<button type="button" className="cc-link" onClick={close}>{CLOSE_LABEL}</button>
			</div>
			<p className="term-note">{TERM_NOTE}</p>
			<div className="term-screen">
				<div id="term-host" />
				{term.state === "opening" && <p className="term-starting" role="status">{TERM_STARTING}</p>}
			</div>
			{term.state === "open" && <TermKeys />}
			{term.state === "ended" && (
				<div className="term-end">
					{term.note && <p>{term.note}</p>}
					<button type="button" className="btn btn-sm" disabled={off} onClick={() => void termApi()?.open("pty")}>{TERM_NEW_LABEL}</button>
				</div>
			)}
		</section>
	);
}
