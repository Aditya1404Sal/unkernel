// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The command list (#command-list: ⌘K or Ctrl+K, the status bar's #status-keys): a search field over the page's
// actions (commands.ts commandsOf, found by matchCommands), each with its keys; one that cannot run now is dimmed with
// why. A press on a row, or Enter in the field on the first match, closes the list and runs the action (runCommand).
// Down and Up move along the field and the rows; Esc in the field clears it first; Esc, or ⌘K again, closes the list,
// and the focus goes back where it was (sheet-focus.ts useFocusReturn); ⌘S and ⌘/ close it and run (listKey).
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { flushSync } from "react-dom";
import { uiPalette, useAndroidUi } from "../../android-ui.ts";
import { commandsOf, listKey, matchCommands, runCommand, type Command } from "../../commands.ts";
import { capitalize } from "../../format.ts";
import { COMMANDS_LABEL, COMMANDS_SEARCH_LABEL, commandsNone } from "../../wasmdroid-text.ts";
import { Dialog } from "../Dialog.tsx";
import { useFocusReturn } from "./sheet-focus.ts";
import { searchKey } from "./SettingsPanel.tsx";

const close = () => uiPalette(null);
/** A row's press: the list closes first (the focus back where it was), then the action runs; a dimmed one does nothing. */
function choose(c: Command) {
	if (!c.enabled) return;
	flushSync(close);
	runCommand(c.id);
}

export function CommandList() {
	// The whole state only while open: the list follows what each action needs.
	const s = useAndroidUi((x) => (x.bench.palette === "commands" ? x : null));
	const open = s !== null;
	const [q, setQ] = useState("");
	const field = useRef<HTMLInputElement>(null);
	const rows = useRef<HTMLUListElement>(null);
	useFocusReturn(open);
	// After the dialog's own effect (it is a child), which opened it: a new search each time.
	useEffect(() => {
		if (!open) return;
		setQ("");
		field.current?.focus();
	}, [open]);
	const found = s ? matchCommands(commandsOf(s), q) : [];
	const keys = (e: KeyboardEvent<HTMLDialogElement>) => {
		if (listKey(e, "commands", close) || (e.key !== "ArrowDown" && e.key !== "ArrowUp")) return;
		const stops = [field.current, ...(rows.current?.querySelectorAll<HTMLButtonElement>(".b-cmd") ?? [])].filter((x) => x !== null);
		const at = stops.indexOf(document.activeElement as HTMLInputElement);
		const to = Math.max(0, Math.min(stops.length - 1, at + (e.key === "ArrowDown" ? 1 : -1)));
		e.preventDefault();
		stops[to]?.focus();
	};
	return (
		<Dialog id="command-list" open={open} onCancel={close} size="sheet" label={COMMANDS_LABEL} className="alert-top b-cmds" onKeyDown={keys}>
			{open && (
				<>
					<input id="command-search" type="search" ref={field} className="field b-search" aria-label={COMMANDS_SEARCH_LABEL} placeholder={COMMANDS_SEARCH_LABEL}
						autoComplete="off" spellCheck={false} value={q} onChange={(e) => setQ(e.currentTarget.value)}
						onKeyDown={(e) => {
							searchKey(e, q, () => setQ(""));
							if (e.key !== "Enter") return;
							e.preventDefault();
							if (found[0]) choose(found[0]);
						}} />
					<ul ref={rows} className="b-cmd-list" aria-label={COMMANDS_LABEL}>
						{found.map((c) => (
							<li key={c.id}>
								<button type="button" className="b-cmd" aria-disabled={!c.enabled || undefined} onClick={() => choose(c)}>
									<span className="b-cmd-name">{c.label}</span>
									{c.why && <span className="b-cmd-why">{capitalize(c.why)}</span>}
									{c.keys && <kbd className="b-kbd">{c.keys}</kbd>}
								</button>
							</li>
						))}
					</ul>
					{found.length === 0 && <p className="b-cmd-none" role="status">{commandsNone(q)}</p>}
				</>
			)}
		</Dialog>
	);
}
