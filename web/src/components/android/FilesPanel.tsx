// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The Get files list and its two shells (the approved mockup's scenes 4 and 5). FilesList is the phone's shared folders:
// the tabs, one row per file (badge, name, its sub-path, size and age, Save), the room left and Save all (.zip).
// - FilesPanel (#files-panel), on a wide page: a non-modal panel over the column (absolute, opaque, its own scroll) with
//   GET_FILES_LABEL and Close; the panel behind it is inert while it shows. Esc inside it closes it (preventDefault, so
//   the portal's Esc leaves it alone) and gives the focus back to #row-getfiles.
// - FilesSheet (#files-sheet), on a stacked page: More's popover rules (a bottom sheet below 640 px) with the Add files
//   box (#files-add, which clicks #filesinput), GET_FILES_HEAD and the list; Esc or a press outside closes it.
// PhoneRow.tsx has the tiles and #filesinput; the store's filesOpen says which shell shows.
import { useEffect, useRef, type KeyboardEvent as ReactKey } from "react";
import { relParts, type SharedFile } from "../../android-files.ts";
import { filesApi, filesOff, uiFiles, useAndroidUi, type FilesListUi } from "../../android-ui.ts";
import { useOutsidePress } from "../../hooks.ts";
import {
	ADD_BOX_NOTE, ADD_FILES_LABEL, CLOSE_LABEL, FILES_EMPTY, FILES_KEEP, FILES_LABEL, FILES_LEAD, FILES_READING, FILES_TABS, GET_FILES_HEAD, GET_FILES_LABEL,
	SAVE_ALL_LABEL, SAVE_LABEL, SAVING_LABEL, fileAge, fileBadge, fileSizeText, filesListFailed, olderNotListed, roomFree, type FileTone,
} from "../../wasmdroid-text.ts";

/** The badge's colour per kind of file. */
const TONES: Record<FileTone, string> = { doc: "#fde68a", image: "#bfdbfe", audio: "#bbf7d0", video: "#fbcfe8", app: "#e9d5ff", other: "#e4e4e7" };
const transfers = (s: { portal: { kind: string } }) => s.portal.kind === "in" || s.portal.kind === "out";

/** Closes Files; `focus` gives the focus back to the control that opened it. */
function closeFiles(focus?: string) {
	uiFiles({ filesOpen: false });
	if (focus) document.getElementById(focus)?.focus();
}

/** A listed file's age: its mtime on the guest's clock, dated by when the guest listed. */
const ageOf = (f: SharedFile, l: Extract<FilesListUi, { state: "ok" }>) => fileAge(new Date(l.at - (l.guestNow - f.mtime) * 1000), new Date(l.at));

export function FilesList() {
	const tab = useAndroidUi((s) => s.filesTab);
	const list = useAndroidUi((s) => s.filesList);
	const saving = useAndroidUi((s) => s.filesSaving);
	const busy = useAndroidUi(transfers);
	// No phone, an ended session or a save of the phone: nothing to read or save (the flow refuses it too).
	const off = useAndroidUi(filesOff);
	const shown = list && list.tab === tab ? list : null;
	const ok = shown?.state === "ok" ? shown : null;
	const pick = (t: (typeof FILES_TABS)[number]) => {
		uiFiles({ filesTab: t });
		filesApi()?.list(t);
	};
	return (
		<div className="files-list">
			<p className="files-lead">{FILES_LEAD}</p>
			<div role="tablist" className="files-tabs">
				{FILES_TABS.map((t) => (
					<button key={t} id={`files-tab-${t}`} type="button" role="tab" aria-selected={t === tab} disabled={off} className="files-tab" onClick={() => pick(t)}>{t}</button>
				))}
			</div>
			<div role="tabpanel" aria-labelledby={`files-tab-${tab}`} className="files-rows">
				{!shown || shown.state === "reading" ? <p className="files-note">{FILES_READING}</p>
					: shown.state === "error" ? <p className="files-note" role="alert">{filesListFailed(shown.why)}</p>
					: shown.files.length === 0 ? <p className="files-note">{FILES_EMPTY}</p>
					: shown.files.map((f) => {
						const { name, sub } = relParts(f.rel);
						const b = fileBadge(name);
						return (
							<div key={f.path} className="files-row">
								<span className="files-badge" aria-hidden="true" style={{ background: TONES[b.tone] }}>{b.text}</span>
								<span className="files-info">
									<span className="files-name">{name}</span>
									{sub && <span className="files-sub">{sub}</span>}
									<span className="files-meta">{fileSizeText(f.size)} · {ageOf(f, shown)}</span>
								</span>
								<button type="button" className="btn btn-sm files-save" disabled={busy || off} aria-busy={saving === f.path || undefined}
									onClick={() => filesApi()?.save(f)}>{saving === f.path ? SAVING_LABEL : SAVE_LABEL}</button>
							</div>
						);
					})}
			</div>
			{ok && ok.more > 0 && <p className="files-note">{olderNotListed(ok.more)}</p>}
			{ok && ok.room !== null && <p className="files-note">{roomFree(ok.room)}</p>}
			<p className="files-note files-keep">{FILES_KEEP}</p>
			<div className="files-foot">
				<button id="files-save-all" type="button" className="btn btn-sm btn-primary" disabled={!ok || ok.files.length === 0 || busy || off}
					onClick={() => filesApi()?.saveAll()}>{SAVE_ALL_LABEL}</button>
			</div>
		</div>
	);
}

/** The Get files panel over the wide column. */
export function FilesPanel() {
	const open = useAndroidUi((s) => s.filesOpen && s.layout === "wide");
	const box = useRef<HTMLDivElement>(null);
	useEffect(() => {
		if (open) box.current?.focus({ preventScroll: true });
	}, [open]);
	if (!open) return null;
	const key = (e: ReactKey) => {
		if (e.key !== "Escape" || e.defaultPrevented) return;
		e.preventDefault();
		closeFiles("row-getfiles");
	};
	return (
		<div ref={box} id="files-panel" role="region" aria-label={GET_FILES_LABEL} tabIndex={-1} onKeyDown={key}>
			<div className="files-head">
				<h2 className="files-title">{GET_FILES_LABEL}</h2>
				<button type="button" className="btn btn-sm" onClick={() => closeFiles("row-getfiles")}>{CLOSE_LABEL}</button>
			</div>
			<FilesList />
		</div>
	);
}

/** The Files sheet on a stacked page. */
export function FilesSheet() {
	const open = useAndroidUi((s) => s.filesOpen && s.layout === "stack");
	const box = useRef<HTMLDivElement>(null);
	const inside = (t: EventTarget | null) => t instanceof Element && (!!box.current?.contains(t) || !!t.closest("#row-files, dialog"));
	useOutsidePress(inside, (e) => {
		if (e.target instanceof Element && e.target.closest("#fb")) e.stopPropagation();
		closeFiles();
	}, open);
	useEffect(() => {
		if (!open) return;
		box.current?.focus({ preventScroll: true });
		const key = (e: KeyboardEvent) => {
			if (e.key !== "Escape" || e.defaultPrevented) return;
			e.preventDefault();
			closeFiles("row-files");
		};
		document.addEventListener("keydown", key);
		return () => document.removeEventListener("keydown", key);
	}, [open]);
	if (!open) return null;
	return (
		<div ref={box} id="files-sheet" role="dialog" aria-label={FILES_LABEL} tabIndex={-1} className="popover">
			<div className="files-head">
				<h2 className="files-title">{FILES_LABEL}</h2>
				<button type="button" className="btn btn-sm" onClick={() => closeFiles("row-files")}>{CLOSE_LABEL}</button>
			</div>
			<button id="files-add" type="button" className="files-addbox" onClick={() => document.getElementById("filesinput")?.click()}>
				<span className="files-addlabel"><span aria-hidden="true">◉ </span>{ADD_FILES_LABEL}</span>
				<span className="files-addnote">{ADD_BOX_NOTE}</span>
			</button>
			<h3 className="files-subhead">{GET_FILES_HEAD}</h3>
			<FilesList />
		</div>
	);
}

