// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The phone's name (#phone-name) at the top of This phone's card while a phone is on the page; the pen edits it in
// place (renameTabPhone): Enter saves, Esc cancels, the rule and why not under the field.
import { useRef, useState, type KeyboardEvent } from "react";
import { renameTabPhone, useAndroidUi } from "../../android-ui.ts";
import { nameProblem } from "../../phone-names.ts";
import { CANCEL_LABEL, NAME_LABEL, NAME_RULE_TEXT, RENAME_KEYS, RENAME_LABEL, SAVE_LABEL } from "../../wasmdroid-text.ts";
import { PenIcon } from "../icons.tsx";

export function PhoneName() {
	const tab = useAndroidUi((s) => (s.phase === "phone" ? s.tab : null));
	const groups = useAndroidUi((s) => s.phones.groups);
	const pen = useRef<HTMLButtonElement>(null), input = useRef<HTMLInputElement>(null);
	const [editing, setEditing] = useState(false);
	const [value, setValue] = useState("");
	const [err, setErr] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);
	if (tab === null) return null;
	// Kept apart from the other saved phones of its version, as the drawer's Rename.
	const taken = groups.find((g) => g.v === tab.v)?.rows.filter((r) => r.key.id !== tab.id).map((r) => r.name) ?? [];
	const problem = nameProblem(value, tab.v, taken);
	const end = () => {
		setEditing(false);
		requestAnimationFrame(() => pen.current?.focus({ preventScroll: true }));
	};
	const edit = () => {
		setValue(tab.name);
		setErr(null);
		setEditing(true);
		requestAnimationFrame(() => input.current?.select());
	};
	const save = async () => {
		if (busy) return;
		if (!("name" in problem)) return input.current?.focus();
		if (problem.name === tab.name) return end();
		setBusy(true);
		const why = await renameTabPhone(problem.name);
		setBusy(false);
		if (why) {
			setErr(why);
			return input.current?.focus();
		}
		end();
	};
	// Esc leaves the field, not the panel (SidePanel.tsx closes it on Esc).
	const keys = (e: KeyboardEvent) => {
		if (e.key === "Enter") {
			e.preventDefault();
			void save();
		} else if (e.key === "Escape") {
			e.preventDefault();
			e.stopPropagation();
			end();
		}
	};
	return (
		<div className="b-name">
			<p id="phone-name" className="b-phone-name" hidden={editing}>
				<span className="phone-name-text">{tab.name}</span>
				<button ref={pen} type="button" className="b-pen" aria-label={RENAME_LABEL} data-help={RENAME_LABEL} onClick={edit}><PenIcon size={13} stroke={1.6} /></button>
			</p>
			{editing && (
				<div className="b-name-edit" onKeyDown={keys}>
					<input ref={input} className="field ph-input b-name-input" type="text" value={value} aria-label={NAME_LABEL} autoComplete="off" spellCheck={false}
						aria-invalid={!("name" in problem) || !!err || undefined} onChange={(e) => { setValue(e.target.value); setErr(null); }} />
					<p className="ph-rule" data-bad={"rule" in problem || undefined}>{NAME_RULE_TEXT}</p>
					<p className="ph-err" aria-live="polite">{err ?? ("taken" in problem ? problem.taken : "")}</p>
					<div className="b-name-bar">
						<button type="button" className="b-btn small primary" aria-disabled={!("name" in problem) || busy || undefined} onClick={() => void save()}>{SAVE_LABEL}</button>
						<button type="button" className="b-btn small" onClick={end}>{CANCEL_LABEL}</button>
						<span className="b-note">{RENAME_KEYS}</span>
					</div>
				</div>
			)}
		</div>
	);
}
