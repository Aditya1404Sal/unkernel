// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The Files panel (#files-panel, SidePanel.tsx): the phone's shared folders as a tree (FilesTree), the room left, the
// drop area (#files-drop) and the picker (#filesinput); its head's tools (FilesTools) are Add files and Refresh.
import type { ChangeEvent } from "react";
import { relParts, type FolderCount, type SharedFile } from "../../android-files.ts";
import { androidUi, filesApi, filesOff, filesPicked, uiFiles, useAndroidUi, type FilesListUi, type FoldersUi } from "../../android-ui.ts";
import {
	ADD_FILES_LABEL, DCIM_LABEL, FILES_DROP, FILES_EMPTY, FILES_KEEP, FILES_READING, FILES_TABS, FILES_TREE_LABEL, GET_LABEL, GET_ZIP_LABEL, GETTING_LABEL,
	REFRESH_LABEL, fileAge, fileSizeText, filesListFailed, folderLine, getFileLabel, getFolderLabel, olderNotListed, roomFree, type FilesTab,
} from "../../wasmdroid-text.ts";
import { ChevronIcon, DownloadIcon, FileIcon, FolderIcon, RefreshIcon, UploadIcon, ZipIcon } from "../icons.tsx";

const transfers = (s: { portal: { kind: string } }) => s.portal.kind === "in" || s.portal.kind === "out";
type Listed = Extract<FilesListUi, { state: "ok" }>;
/** A listed file's age: its mtime on the guest's clock, dated by when the guest listed. */
const ageOf = (f: SharedFile, l: Listed) => fileAge(new Date(l.at - (l.guestNow - f.mtime) * 1000), new Date(l.at));

/** Add files: the picker at once. */
export const chooseFiles = () => document.getElementById("filesinput")?.click();
/** A folder pressed: the open one closes; another opens in its place and is read. */
export function toggleFolder(tab: FilesTab) {
	if (androidUi.get().filesTab === tab) uiFiles({ filesTab: null });
	else filesApi()?.list(tab);
}
/** DCIM pressed: it opens to show Camera, or closes, and an open Camera with it. */
export function toggleDcim() {
	const s = androidUi.get();
	uiFiles(s.filesDcimOpen ? { filesDcimOpen: false, ...(s.filesTab === "Camera" ? { filesTab: null } : {}) } : { filesDcimOpen: true });
}

/** The head's tools, before its Close: Add files and Refresh. */
export function FilesTools() {
	const off = useAndroidUi(filesOff);
	return (
		<span className="b-tools">
			<button id="files-add" type="button" className="b-tool" aria-label={ADD_FILES_LABEL} data-help={ADD_FILES_LABEL} disabled={off} onClick={chooseFiles}>
				<UploadIcon size={14} stroke={1.8} />
			</button>
			<button type="button" className="b-tool" aria-label={REFRESH_LABEL} data-help={REFRESH_LABEL} disabled={off} onClick={() => filesApi()?.refresh()}>
				<RefreshIcon size={14} stroke={1.8} />
			</button>
		</span>
	);
}

type TreeProps = {
	folders: FoldersUi | null; open: FilesTab | null; dcimOpen: boolean; list: FilesListUi | null; saving: string | null; zipping: FilesTab | null; busy: boolean; off: boolean;
};

/** A file of the open folder: its name, then its sub-path, size and age; Get on hover or focus. */
function FileRow({ f, list, depth, p }: { f: SharedFile; list: Listed; depth: number; p: TreeProps }) {
	const { name, sub } = relParts(f.rel);
	const getting = p.saving === f.path;
	return (
		<li>
			<div className="b-tree-row" data-kind="file" data-depth={depth}>
				<FileIcon size={14} stroke={1.8} />
				<span className="b-tree-file">
					<span className="b-tree-name">{name}</span>
					<span className="b-tree-meta">{[sub, fileSizeText(f.size), ageOf(f, list)].filter(Boolean).join(" · ")}</span>
				</span>
				<button type="button" className="b-btn small b-tree-get" aria-label={getFileLabel(name)} aria-busy={getting || undefined} disabled={p.off || p.busy}
					onClick={() => filesApi()?.save(f)}><DownloadIcon size={12} stroke={1.8} />{getting ? GETTING_LABEL : GET_LABEL}</button>
			</div>
		</li>
	);
}

/** The open folder's files, or its state: reading, why it could not be read, or empty. */
function FolderFiles({ list, depth, p }: { list: FilesListUi | null; depth: number; p: TreeProps }) {
	const note = (text: string, alert = false) => <li className="b-tree-note" data-depth={depth}><span role={alert ? "alert" : undefined}>{text}</span></li>;
	return (
		<ul>
			{!list || list.state === "reading" ? note(FILES_READING)
				: list.state === "error" ? note(filesListFailed(list.why), true)
				: list.files.length === 0 ? note(FILES_EMPTY)
				: list.files.map((f) => <FileRow key={f.path} f={f} list={list} depth={depth} p={p} />)}
			{list?.state === "ok" && list.more > 0 && note(olderNotListed(list.more))}
		</ul>
	);
}

type RowProps = { kind: "folder" | "group"; name: string; c: FolderCount; zip: FilesTab; open: boolean; fold: () => void; depth: number; p: TreeProps };
/** A folder's row: its fold, its count and size, and Get as .zip (of `zip`) on hover or focus if it holds files. */
function FolderRow({ kind, name, c, zip, open, fold, depth, p }: RowProps) {
	const zipping = p.zipping === zip;
	return (
		<div className="b-tree-row" data-kind={kind} data-tab={kind === "folder" ? c.tab : undefined} data-depth={depth || undefined}>
			<button type="button" className="b-tree-fold" aria-expanded={open} disabled={p.off} onClick={fold}>
				<ChevronIcon size={12} className="b-tree-chev" /><FolderIcon size={14} stroke={1.8} /><span className="b-tree-name">{name}</span>
			</button>
			<span className="b-tree-size">{folderLine(c)}</span>
			{c.count > 0 && (
				<button type="button" className="b-btn small b-tree-get" aria-label={getFolderLabel(name)} aria-busy={zipping || undefined} disabled={p.off || p.busy}
					onClick={() => filesApi()?.saveAll(zip)}><ZipIcon size={12} stroke={1.8} />{zipping ? GETTING_LABEL : GET_ZIP_LABEL}</button>
			)}
		</div>
	);
}

/** A folder: it opens and closes in place, its files under it. */
function Folder({ c, depth, p }: { c: FolderCount; depth: number; p: TreeProps }) {
	const open = p.open === c.tab;
	return (
		<li>
			<FolderRow kind="folder" name={c.tab} c={c} zip={c.tab} open={open} fold={() => toggleFolder(c.tab)} depth={depth} p={p} />
			{open && <FolderFiles list={p.list?.tab === c.tab ? p.list : null} depth={depth + 1} p={p} />}
		</li>
	);
}

/** The six folders in FILES_TABS' order, the open one's files under it; DCIM (Camera's line and zip) folds over Camera. */
export function FilesTree(p: TreeProps) {
	const f = p.folders;
	if (!f || f.state === "reading") return <p className="b-note">{FILES_READING}</p>;
	if (f.state === "error") return <p className="b-note" role="alert">{filesListFailed(f.why)}</p>;
	const count = (tab: FilesTab) => f.folders.find((c) => c.tab === tab) ?? { tab, count: 0, bytes: 0 };
	const camera = count("Camera");
	return (
		<ul className="b-tree" aria-label={FILES_TREE_LABEL}>
			{FILES_TABS.map((tab) => tab !== "Camera" ? <Folder key={tab} c={count(tab)} depth={0} p={p} /> : (
				<li key={tab}>
					<FolderRow kind="group" name={DCIM_LABEL} c={camera} zip="Camera" open={p.dcimOpen} fold={toggleDcim} depth={0} p={p} />
					{p.dcimOpen && <ul><Folder c={camera} depth={1} p={p} /></ul>}
				</li>
			))}
		</ul>
	);
}

/** Files chosen with the picker go in (filesPicked); the input is emptied so the same file can be chosen again. */
const picked = (e: ChangeEvent<HTMLInputElement>) => {
	const input = e.currentTarget, files = [...(input.files ?? [])];
	input.value = "";
	filesPicked(files);
};

export function FilesPanel() {
	const folders = useAndroidUi((s) => s.filesFolders);
	const open = useAndroidUi((s) => s.filesTab);
	const dcimOpen = useAndroidUi((s) => s.filesDcimOpen);
	const list = useAndroidUi((s) => s.filesList);
	const saving = useAndroidUi((s) => s.filesSaving);
	const zipping = useAndroidUi((s) => s.filesZip);
	const busy = useAndroidUi(transfers);
	// No phone, an ended session or a save of the phone: nothing to read or save (the flow refuses it too).
	const off = useAndroidUi(filesOff);
	const room = folders?.state === "ok" ? folders.room : null;
	return (
		<>
			<FilesTree folders={folders} open={open} dcimOpen={dcimOpen} list={list} saving={saving} zipping={zipping} busy={busy} off={off} />
			<div className="b-files-notes">
				{room !== null && <p className="b-note">{roomFree(room)}</p>}
				<p className="b-note">{FILES_KEEP}</p>
			</div>
			<div id="files-drop" className="b-files-drop">
				<b>{FILES_DROP[0]}</b>
				<span>{FILES_DROP[1]}<button type="button" className="b-files-choose" disabled={off} onClick={chooseFiles}>{FILES_DROP[2]}</button></span>
			</div>
			<input id="filesinput" type="file" multiple hidden onChange={picked} />
		</>
	);
}
