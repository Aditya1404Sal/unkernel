// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Pooya Parsa <pooya@pi0.io>
// The file views' dialogs (Dialog.tsx), one of each for the page (App.tsx):
// a name that is taken where files are copied or moved to
// (files/actions.ts conflict$), Open With and Properties (files/open.ts).
import { useEffect, useState, useSyncExternalStore } from "react";
import { describe, dirName, mimeOf, opensMime, type FileEntry } from "../../core/index.ts";
import { conflict$, download, setMode } from "../../files/actions.ts";
import { fileDetails, listApps, listFolder } from "../../files/guest.ts";
import { launchEntry, openWith$, properties$ } from "../../files/open.ts";
import { guest } from "../../files/service.ts";
import { openViewer } from "../../files/window.ts";
import { fmtBytes } from "../../format.ts";
import { AlertButton, AlertContent, Dialog } from "../Dialog.tsx";
import { FileIcon } from "./FileIcon.tsx";

/** The button that has the focus when its dialog opens: the attribute, which showModal() reads (React's autoFocus comes too early for it). */
const first = (el: HTMLButtonElement | null): void => el?.setAttribute("autofocus", "");

export function FileDialogs() {
	return <><Conflict /><OpenWith /><Properties /></>;
}

function Conflict() {
	const { ask } = useSyncExternalStore(conflict$.subscribe, conflict$.get);
	const one = ask?.names.length === 1;
	return (
		<Dialog id="files-conflict" open={!!ask} size="wide" labelledBy="files-conflict-title" describedBy="files-conflict-msg" onCancel={() => ask?.answer(null)}>
			{ask && (
				<AlertContent id="files-conflict" icon="caution" title={one ? `"${ask.names[0]}" is there already` : `${ask.names.length} of the names are there already`}
					msg={`In ${ask.dir}. Replace moves what is there to the trash.`} detail={one ? undefined : ask.names.slice(0, 50).join("\n")}
					actions={<>
						<AlertButton onClick={() => ask.answer(null)}>Cancel</AlertButton>
						<AlertButton onClick={() => ask.answer("replace")}>Replace</AlertButton>
						<AlertButton kind="primary" ref={first} onClick={() => ask.answer("keep")}>Keep Both</AlertButton>
					</>} />
			)}
		</Dialog>
	);
}

function OpenWith() {
	const { entry } = useSyncExternalStore(openWith$.subscribe, openWith$.get);
	const [apps, setApps] = useState<FileEntry[] | null>(null);
	const close = () => openWith$.set({ entry: null });
	useEffect(() => {
		if (!entry) return;
		let on = true;
		setApps(null);
		const mime = mimeOf(entry.name), fits = (a: FileEntry) => Number(opensMime(a.app?.mimeTypes ?? [], mime));
		(async () => listApps(guest()))().then((l) => { if (on) setApps(l.sort((a, b) => fits(b) - fits(a) || a.label!.localeCompare(b.label!))); }, () => { if (on) setApps([]); });
		return () => { on = false; };
	}, [entry]);
	return (
		<Dialog id="files-with" open={!!entry} size="wide" labelledBy="files-with-title" onCancel={close}>
			{entry && (
				<AlertContent id="files-with" title={`Open "${entry.name}" with`} actions={<AlertButton onClick={close}>Cancel</AlertButton>}>
					<div className="files-apps">
						<button type="button" ref={first} onClick={() => { close(); openViewer(entry, "text"); }}><span>Text editor</span><small>in this page</small></button>
						{apps?.map((a) => (
							<button key={a.path} type="button" onClick={() => { close(); void launchEntry(a.app!, a.path, [entry.path], true); }}>
								<FileIcon entry={a} size={22} /><span>{a.label}</span><small>{a.app!.comment}</small>
							</button>
						))}
						<button type="button" onClick={() => { close(); download([entry.path]); }}><span>Save to This Computer</span><small>and open it there</small></button>
						{!apps?.length && <p className="files-note" role="status">{apps ? "No applications are installed in the guest." : "Looking for the guest's applications…"}</p>}
					</div>
				</AlertContent>
			)}
		</Dialog>
	);
}

const WHO = ["Owner", "Group", "Others"], MAY = ["Read", "Write", "Run"];

function Properties() {
	const { entry } = useSyncExternalStore(properties$.subscribe, properties$.get);
	const close = () => properties$.set({ entry: null });
	return (
		<Dialog id="files-props" open={!!entry} size="sheet" labelledBy="files-props-title" onCancel={close}>
			{entry && <Details key={entry.path} entry={entry} close={close} />}
		</Dialog>
	);
}

function Details({ entry, close }: { entry: FileEntry; close: () => void }) {
	// As it is now: a folder's own menu knows only its path, and a mode may have changed.
	const [e, setE] = useState(entry);
	const [more, setMore] = useState<{ target: string | null; bytes: number | null } | null>(null);
	const load = async () => {
		const now = (await listFolder(guest(), dirName(entry.path))).find((x) => x.path === entry.path);
		if (now) setE(now);
	};
	useEffect(() => {
		const ac = new AbortController();
		load().catch(() => {});
		(async () => fileDetails(guest(), entry.path, ac.signal))().then(setMore, () => {});
		return () => ac.abort();
	}, []);
	const size = e.kind === "file" && !e.link ? e.size : more?.bytes;
	const facts: [string, string][] = [
		["Kind", e.app ? "Application" : describe(e)], ["Where", dirName(e.path)],
		...(more?.target ? [["Links to", more.target] as [string, string]] : []),
		...(e.link ? [] : [["Size", size != null ? `${fmtBytes(size)}${e.kind === "file" ? ` (${size.toLocaleString()} bytes)` : ""}` : "…"] as [string, string]]),
		...(e.mtime ? [["Modified", new Date(e.mtime).toLocaleString()] as [string, string]] : []),
		...(e.owner ? [["Owner", `${e.owner}, group ${e.group}`] as [string, string]] : []),
		...(e.app?.exec ? [["Runs", e.app.exec] as [string, string]] : []),
	];
	return (
		<AlertContent id="files-props" title={e.label ?? e.name} actions={<AlertButton kind="primary" ref={first} onClick={close}>Done</AlertButton>}>
			<div className="files-props-pic"><FileIcon entry={e} size={56} /></div>
			<dl className="files-facts">{facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
			{/* A link has no mode of its own. */}
			{!e.link && e.owner && (
				<table className="files-mode">
					<thead><tr><th scope="col">Permissions</th>{MAY.map((m) => <th key={m} scope="col">{m === "Run" && e.kind === "dir" ? "Enter" : m}</th>)}</tr></thead>
					<tbody>{WHO.map((who, w) => (
						<tr key={who}><th scope="row">{who}</th>{MAY.map((m, b) => {
							const bit = 1 << ((2 - w) * 3 + 2 - b);
							return <td key={m}><input type="checkbox" aria-label={`${who}: ${m}`} checked={(e.mode & bit) !== 0} onChange={() => void setMode(e.path, e.mode ^ bit).then(() => load().catch(() => {}))} /></td>;
						})}</tr>
					))}</tbody>
				</table>
			)}
		</AlertContent>
	);
}
