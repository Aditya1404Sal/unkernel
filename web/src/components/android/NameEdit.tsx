// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// A phone's name edited in place (This phone's name, a drawer row's Rename): its state and Save (useNameEdit), the
// field (Enter saves, Esc cancels) and the rule and why not under it.
import { useRef, useState, type RefObject } from "react";
import type { AndroidVersion } from "../../android-versions.ts";
import { nameProblem, nameSaver } from "../../phone-names.ts";
import { NAME_LABEL, NAME_RULE_TEXT } from "../../wasmdroid-text.ts";

export interface NameEdit {
	input: RefObject<HTMLInputElement | null>;
	value: string;
	err: string | null;
	busy: boolean;
	problem: ReturnType<typeof nameProblem>;
	/** Opens the edit on the current name, selected. */
	begin(): void;
	type(value: string): void;
	save(): Promise<void>;
	cancel(): void;
}

/**
 * `name` edited against the other names of version `v` (`taken`): `rename` renames, or says why not; `end` closes the
 * edit (after a rename, the same name or Cancel).
 */
export function useNameEdit(name: string, v: AndroidVersion, taken: readonly string[], rename: (name: string) => Promise<string | null>, end: () => void): NameEdit {
	const input = useRef<HTMLInputElement>(null);
	const [value, setValue] = useState(name);
	const [err, setErr] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);
	const [saver] = useState(nameSaver);
	const problem = nameProblem(value, v, taken);
	const field = () => input.current?.focus();
	return {
		input, value, err, busy, problem,
		begin: () => {
			setValue(name);
			setErr(null);
			requestAnimationFrame(() => {
				input.current?.focus({ preventScroll: true });
				input.current?.select();
			});
		},
		type: (x) => {
			setValue(x);
			setErr(null);
		},
		save: async () => {
			const r = await saver(problem, name, async (n) => {
				setBusy(true);
				try {
					return await rename(n);
				} finally {
					setBusy(false);
				}
			});
			if (r.kind === "end") end();
			else if (r.kind === "why") {
				setErr(r.why);
				field();
			} else if (r.kind === "field") field();
		},
		cancel: end,
	};
}

/** Save is off while the name breaks the rule, is taken, or a rename runs. */
export const saveOff = (edit: NameEdit) => !("name" in edit.problem) || edit.busy;

/** The name's field: Enter saves; Esc cancels the edit, not the panel (SidePanel.tsx closes that on Esc). */
export function NameInput({ edit, className }: { edit: NameEdit; className: string }) {
	return (
		<input ref={edit.input} className={className} type="text" value={edit.value} aria-label={NAME_LABEL} autoComplete="off" spellCheck={false}
			aria-invalid={!("name" in edit.problem) || !!edit.err || undefined} onChange={(e) => edit.type(e.target.value)}
			onKeyDown={(e) => {
				if (e.key === "Enter") {
					e.preventDefault();
					void edit.save();
				} else if (e.key === "Escape") {
					e.preventDefault();
					e.stopPropagation();
					edit.cancel();
				}
			}} />
	);
}

/** The rule (marked while the name breaks it), then why not: a taken name, or the rename's refusal. */
export function NameNotes({ edit }: { edit: NameEdit }) {
	return (
		<>
			<p className="ph-rule" data-bad={"rule" in edit.problem || undefined}>{NAME_RULE_TEXT}</p>
			<p className="ph-err" aria-live="polite">{edit.err ?? ("taken" in edit.problem ? edit.problem.taken : "")}</p>
		</>
	);
}
