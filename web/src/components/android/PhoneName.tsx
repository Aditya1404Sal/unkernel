// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The phone's name (#phone-name) at the top of This phone's card while a phone is on the page; the pen edits it in
// place (NameEdit.tsx, renameTabPhone): Enter saves, Esc cancels, the rule and why not under the field.
import { useRef, useState } from "react";
import { renameTabPhone, useAndroidUi } from "../../android-ui.ts";
import { DEFAULT_ANDROID } from "../../android-versions.ts";
import { CANCEL_LABEL, RENAME_KEYS, RENAME_LABEL, SAVE_LABEL } from "../../wasmdroid-text.ts";
import { PenIcon } from "../icons.tsx";
import { NameInput, NameNotes, saveOff, useNameEdit } from "./NameEdit.tsx";

export function PhoneName() {
	const tab = useAndroidUi((s) => (s.phase === "phone" ? s.tab : null));
	const groups = useAndroidUi((s) => s.phones.groups);
	const pen = useRef<HTMLButtonElement>(null);
	const [editing, setEditing] = useState(false);
	// Kept apart from the other saved phones of its version, as the drawer's Rename.
	const taken = tab ? groups.find((g) => g.v === tab.v)?.rows.filter((r) => r.key.id !== tab.id).map((r) => r.name) ?? [] : [];
	const edit = useNameEdit(tab?.name ?? "", tab?.v ?? DEFAULT_ANDROID, taken, renameTabPhone, () => {
		setEditing(false);
		requestAnimationFrame(() => pen.current?.focus({ preventScroll: true }));
	});
	if (tab === null) return null;
	return (
		<div className="b-name">
			<p id="phone-name" className="b-phone-name" hidden={editing}>
				<span className="phone-name-text">{tab.name}</span>
				<button ref={pen} type="button" className="b-pen" aria-label={RENAME_LABEL} data-help={RENAME_LABEL} onClick={() => { edit.begin(); setEditing(true); }}>
					<PenIcon size={13} stroke={1.6} />
				</button>
			</p>
			{editing && (
				// Esc on Save or Cancel cancels the edit, and the side panel's Esc skips it (the field's own stops there).
				<div className="b-name-edit" onKeyDown={(e) => {
					if (e.key !== "Escape") return;
					e.preventDefault();
					edit.cancel();
				}}>
					<NameInput edit={edit} className="field ph-input b-name-input" />
					<NameNotes edit={edit} />
					<div className="b-name-bar">
						<button type="button" className="b-btn small primary" aria-disabled={saveOff(edit) || undefined} onClick={() => void edit.save()}>{SAVE_LABEL}</button>
						<button type="button" className="b-btn small" onClick={edit.cancel}>{CANCEL_LABEL}</button>
						<span className="b-note">{RENAME_KEYS}</span>
					</div>
				</div>
			)}
		</div>
	);
}
