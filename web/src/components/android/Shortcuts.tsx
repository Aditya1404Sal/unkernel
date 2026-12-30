// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The shortcuts list (#shortcuts: ⌘/ or Ctrl+/, Settings' Help, the command list): the page's keys (commands.ts
// shortcutRows), with ⌘ on macOS and iPadOS and Ctrl elsewhere, and the note that Android does not get the page's three.
// Close, Esc or ⌘/ again closes it, and the focus goes back where it was (sheet-focus.ts useFocusReturn); ⌘K and ⌘S
// close it and run (listKey).
import { useEffect, useRef } from "react";
import { uiPalette, useAndroidUi } from "../../android-ui.ts";
import { listKey, modKey, shortcutRows } from "../../commands.ts";
import { CLOSE_LABEL, KEYS_LABEL, keysNote } from "../../wasmdroid-text.ts";
import { AlertButton, Dialog } from "../Dialog.tsx";
import { useFocusReturn } from "./sheet-focus.ts";

const close = () => uiPalette(null);
const ROWS = shortcutRows();

export function Shortcuts() {
	const open = useAndroidUi((s) => s.bench.palette === "keys");
	const closeButton = useRef<HTMLButtonElement>(null);
	useFocusReturn(open);
	// After the dialog's own effect (it is a child), which opened it.
	useEffect(() => {
		if (open) closeButton.current?.focus();
	}, [open]);
	return (
		<Dialog id="shortcuts" open={open} onCancel={close} size="wide" labelledBy="shortcuts-title" className="b-keys" onKeyDown={(e) => void listKey(e, "keys", close)}>
			{open && (
				<>
					<h2 id="shortcuts-title" className="b-keys-title">{KEYS_LABEL}</h2>
					<dl className="b-keys-list">
						{ROWS.map((r) => <div key={r.keys} className="b-key-row"><dt><kbd className="b-kbd">{r.keys}</kbd></dt><dd>{r.what}</dd></div>)}
					</dl>
					<p className="b-keys-note">{keysNote(modKey(""))}</p>
					<div className="alert-actions"><AlertButton ref={closeButton} kind="primary" onClick={close}>{CLOSE_LABEL}</AlertButton></div>
				</>
			)}
		</Dialog>
	);
}
