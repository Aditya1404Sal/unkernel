// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Pooya Parsa <pooya@pi0.io>
// A Files window's body (files/window.ts opens it): a toolbar (back,
// forward, up, the path, a filter, the layout, the folder's menu), the
// places at the left (under NARROW px wide: in a menu of the toolbar's), the
// folder (FileView.tsx), and a status line: what is selected, an operation
// under way, the free space.
// - The path: its folders as buttons, which also take drops; a click beside
//   them or Ctrl-L (⌘L) edits it as text (~, .. and relative paths too).
// - Keys anywhere in the window: Alt-arrows (back, forward, up, open) and
//   Backspace (up), Ctrl-L the path, Ctrl-F the filter, Ctrl-H hidden files,
//   F5 reload; the rest is the view's.
// - It lists once the system runs, and again when it goes on after a pause
//   (service.ts filesReady()).
// - The window's focus (wm.ts) moves the DOM focus to the view, and losing
//   it gives it up, as in the Docs window.
import { Fragment, useEffect, useMemo, useRef, useState, useSyncExternalStore, type KeyboardEvent, type ReactNode } from "react";
import { baseName, dirName, joinPath, resolvePath, type FileEntry } from "../../core/index.ts";
import { busy$, emptyTrash } from "../../files/actions.ts";
import { APPS, createPane, filesReady, isTrash, loadPlaces, places$, refreshPanes, trashDir, watchPane, type Pane } from "../../files/service.ts";
import { diskSpace, type Places } from "../../files/guest.ts";
import { guest } from "../../files/service.ts";
import { openEntries } from "../../files/open.ts";
import { fmtBytes, plural } from "../../format.ts";
import { useSize } from "../../hooks.ts";
import { toggleLauncher } from "../../launcher.ts";
import { store } from "../../prefs.ts";
import { ui$, useStore } from "../../store.ts";
import { APPLE, isVisible, useWm, wm, wm$ } from "../../wm.ts";
import { ChevronIcon, FilesIcon, FindIcon, GridIcon, LogIcon } from "../icons.tsx";
import { Menu, type MenuEntry } from "../Menu.tsx";
import { FileView, type Layout } from "./FileView.tsx";
import { FolderArt, TrashArt } from "./FileIcon.tsx";
import { folderMenu } from "./menu.tsx";

/** Under this width the places are in a menu. */
const NARROW = 560;

interface Place { path: string; label: string; sign: string }
/** The sidebar's places, in two groups: the user's folders, and the machine's. */
function placesOf(p: Places): Place[][] {
	return [
		[
			{ path: p.home, label: "Home", sign: "home" }, { path: p.desktop, label: "Desktop", sign: "desktop" }, { path: p.documents, label: "Documents", sign: "documents" },
			{ path: p.downloads, label: "Downloads", sign: "downloads" }, { path: p.pictures, label: "Pictures", sign: "pictures" }, { path: p.music, label: "Music", sign: "music" }, { path: p.videos, label: "Videos", sign: "videos" },
		],
		[{ path: APPS, label: "Applications", sign: "apps" }, { path: "/", label: "File System", sign: "" }, { path: trashDir(p), label: "Trash", sign: "trash" }],
	];
}
const PlaceIcon = ({ sign, size }: { sign: string; size: number }) => (sign === "trash" ? <TrashArt size={size} /> : <FolderArt size={size} sign={sign} />);

/** What a folder is called: a place's name, else its own. */
function titleOf(path: string, p: Places | null): string {
	return (p && placesOf(p).flat().find((x) => x.path === path)?.label) ?? (path === APPS ? "Applications" : path === "/" ? "File System" : baseName(path));
}

export function FilesApp({ id, path: start, select }: { id: string; path?: string; select?: readonly string[] }) {
	const ready = useStore((s) => filesReady(s));
	const { places } = useSyncExternalStore(places$.subscribe, places$.get);
	const [failed, setFailed] = useState<string | null>(null);
	// Where it starts may be the home folder, which the guest knows.
	const path = start ?? places?.home;
	useEffect(() => {
		if (!ready || places) return;
		setFailed(null);
		loadPlaces().catch((e: unknown) => setFailed((e as Error)?.message ?? String(e)));
	}, [ready, places]);
	return (
		<div id={id} className="files files-app">
			{path && places
				? <Browser id={id} path={path} places={places} ready={ready} select={select} />
				: <Empty title={failed ? "The files could not be read" : ready ? "Opening…" : "Your files show here once the system is running"} detail={failed ?? undefined} />}
		</div>
	);
}

function Empty({ title, detail, children }: { title: string; detail?: string; children?: ReactNode }) {
	return <div className="files-empty" role="status"><p>{title}</p>{detail && <p className="files-note">{detail}</p>}{children}</div>;
}

function Browser({ id, path: start, places, ready, select }: { id: string; path: string; places: Places; ready: boolean; select?: readonly string[] }) {
	const pane: Pane = useMemo(() => createPane(start, { shown: () => { const w = wm.get(id); return !!w && isVisible(w, wm$.get()); } }), []);
	const { view } = pane;
	const s = useSyncExternalStore(view.state$.subscribe, view.state$.get);
	const focused = useWm((w) => w.focused === id);
	const [layout, setLayout] = useState<Layout>(store("files-layout") === "list" ? "list" : "grid");
	const [editing, setEditing] = useState(false);
	const [filtering, setFiltering] = useState(false);
	const [menu, setMenu] = useState<{ at: DOMRect; items: MenuEntry[]; label: string } | null>(null);
	const [el, setEl] = useState<HTMLDivElement | null>(null);
	const narrow = useSize(el).w < NARROW;
	const filter = useRef<HTMLInputElement>(null);
	const title = titleOf(s.path, places);

	useEffect(() => watchPane(pane), [pane]);
	const first = useRef(select);
	useEffect(() => { if (ready) { void view.refresh(first.current); first.current = undefined; } }, [ready]);
	useEffect(() => { wm.update(id, { title }); }, [title]);
	// A folder left takes its filter along (core/files.ts).
	useEffect(() => { setFiltering(false); setEditing(false); }, [s.path]);

	const focusView = () => el?.querySelector<HTMLElement>(".files-view")?.focus({ preventScroll: true });
	useEffect(() => {
		const at = document.activeElement;
		if (!el) return;
		if (focused) { if (!at || !el.contains(at)) focusView(); } else if (at instanceof HTMLElement && el.contains(at)) at.blur();
	}, [focused, el]);

	const canUp = s.path.startsWith("/") && s.path !== "/";
	const go = (p: string) => { void view.go(p); focusView(); };
	const swap = () => { const l = layout === "grid" ? "list" : "grid"; setLayout(l); store("files-layout", l); };
	const hide = () => { view.setHidden(!s.hidden); store("files-hidden", s.hidden ? "0" : "1"); };

	const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
		const field = e.target instanceof HTMLInputElement, mod = (APPLE ? e.metaKey : e.ctrlKey) && !e.altKey && !e.shiftKey, k = e.key.toLowerCase();
		if (mod && k === "l") setEditing(true);
		else if (mod && k === "f") { setFiltering(true); filter.current?.select(); }
		else if (mod && k === "h") hide();
		else if (e.key === "F5") void refreshPanes();
		else if (field) return;
		else if (e.altKey && e.key === "ArrowLeft") void view.back();
		else if (e.altKey && e.key === "ArrowRight") void view.forward();
		else if ((e.altKey && e.key === "ArrowUp") || (e.key === "Backspace" && !mod)) { if (canUp) void view.up(); }
		else if (e.altKey && e.key === "ArrowDown") void openEntries(view.selection(), pane);
		else return;
		e.preventDefault();
		e.stopPropagation();
	};
	const open = (label: string, items: () => MenuEntry[]) => (e: { currentTarget: HTMLElement }) => setMenu({ at: e.currentTarget.getBoundingClientRect(), items: items(), label });

	const trash = isTrash(s.path);
	const empty = !ready && !s.entries.length ? <Empty title="The system is not running" />
		: s.loading ? null
		: s.error !== null ? <Empty title="This folder cannot be shown" detail={s.error}>{canUp && <button type="button" className="btn btn-sm" onClick={() => void view.go(dirName(s.path))}>Go Up</button>}</Empty>
		: s.filter ? <Empty title={`Nothing here has "${s.filter}" in its name`} />
		: s.path === APPS ? (
			<Empty title="No applications are installed in the guest" detail="Those installed with a .desktop file show here. The launcher has more to install.">
				<button type="button" className="btn btn-sm" onClick={() => { if (!ui$().get().launcher) toggleLauncher(); }}>Open the Launcher</button>
			</Empty>
		)
		: <Empty title={trash ? "The trash is empty" : "This folder is empty"} detail={!s.hidden && s.all.length ? `${plural(s.all.length, "hidden file")}` : undefined} />;

	return (
		<div ref={setEl} className="files-frame" onKeyDown={onKey}>
			<div className="files-bar" role="toolbar" aria-label="Folder">
				{narrow && <Tool label="Places" onClick={open("Places", () => placesOf(places).flatMap((g, i) => [...(i ? [null] : []), ...g.map((p) => ({ label: p.label, icon: <PlaceIcon sign={p.sign} size={16} />, run: () => go(p.path) }))]))}><FilesIcon size={15} /></Tool>}
				<Tool label="Back" disabled={!s.canBack} onClick={() => void view.back()}><span className="files-flip"><ChevronIcon size={15} /></span></Tool>
				<Tool label="Forward" disabled={!s.canForward} onClick={() => void view.forward()}><ChevronIcon size={15} /></Tool>
				<Tool label="Up" disabled={!canUp} onClick={() => void view.up()}><span className="files-turn"><ChevronIcon size={15} /></span></Tool>
				{editing
					? <PathField path={s.path} places={places} done={(p) => { setEditing(false); if (p !== null) void view.go(p); requestAnimationFrame(focusView); }} />
					: <Crumbs path={s.path} places={places} go={go} edit={() => setEditing(true)} />}
				{filtering
					? <input ref={filter} autoFocus type="text" value={s.filter} placeholder="Filter" aria-label="Filter this folder by name" spellCheck={false} className="files-filter field"
						onChange={(e) => view.setFilter(e.target.value)} onBlur={() => { if (!view.state$.get().filter) setFiltering(false); }}
						onKeyDown={(e) => {
							if (e.key === "Escape") { view.setFilter(""); setFiltering(false); focusView(); } else if (e.key === "Enter" || e.key === "ArrowDown") { view.step(0); focusView(); } else return;
							e.preventDefault();
							e.stopPropagation();
						}} />
					: <Tool label="Filter" onClick={() => setFiltering(true)}><FindIcon size={15} /></Tool>}
				<Tool label={layout === "grid" ? "Show as a list" : "Show as icons"} onClick={swap}>{layout === "grid" ? <LogIcon size={15} /> : <GridIcon size={15} />}</Tool>
				<Tool label="Folder menu" onClick={open("Folder", () => folderMenu(pane))}><svg width={15} height={15} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="12" cy="5" r="1.8" /><circle cx="12" cy="12" r="1.8" /><circle cx="12" cy="19" r="1.8" /></svg></Tool>
				{s.loading && ready && <span aria-hidden="true" className="files-loading" />}
			</div>
			<div className="files-main">
				{!narrow && (
					<nav className="files-side" aria-label="Places">
						{placesOf(places).map((g, i) => (
							<div key={i}>
								{g.map((p) => (
									<button key={p.path} type="button" aria-current={p.path === s.path || undefined} data-drop-dir={p.path === APPS ? undefined : p.path} onClick={() => go(p.path)}>
										<PlaceIcon sign={p.sign} size={18} /><span>{p.label}</span>
									</button>
								))}
							</div>
						))}
					</nav>
				)}
				<div className="files-content">
					{trash && s.all.length > 0 && <div className="files-strip"><span>Deleted files stay here until the trash is emptied.</span><button type="button" className="btn btn-sm" onClick={() => void emptyTrash()}>Empty Trash…</button></div>}
					<FileView pane={pane} layout={layout} label={title} dropDir={s.path === APPS ? undefined : s.path} empty={empty} selectAll />
				</div>
			</div>
			<Status pane={pane} ready={ready} path={s.path} entries={s.entries} selected={s.selected} />
			{menu && <Menu label={menu.label} items={menu.items} anchor={menu.at} onClose={(how) => { setMenu(null); if (how !== "away") focusView(); }} />}
		</div>
	);
}

function Tool({ label, children, ...rest }: { label: string; disabled?: boolean; onClick: (e: { currentTarget: HTMLElement }) => void; children: ReactNode }) {
	return <button type="button" className="files-tool" title={label} aria-label={label} {...rest}>{children}</button>;
}

/** The path's folders; within the home folder they start there. */
function Crumbs({ path, places, go, edit }: { path: string; places: Places; go: (path: string) => void; edit: () => void }) {
	const box = useRef<HTMLDivElement>(null);
	const list = useMemo(() => {
		if (path === APPS || isTrash(path)) return [path];
		const home = places.home !== "/" && (path === places.home || path.startsWith(`${places.home}/`)), out = [home ? places.home : "/"];
		for (const part of path.slice(out[0]!.length).split("/").filter(Boolean)) out.push(joinPath(out[out.length - 1]!, part));
		return out;
	}, [path, places]);
	useEffect(() => { if (box.current) box.current.scrollLeft = box.current.scrollWidth; }, [path]);
	return (
		<div ref={box} className="files-crumbs" onClick={(e) => { if (e.target === e.currentTarget) edit(); }}>
			{list.map((p, i) => (
				<Fragment key={p}>
					{i > 0 && <span aria-hidden="true">/</span>}
					<button type="button" aria-current={i === list.length - 1 ? "location" : undefined} data-drop-dir={p === APPS ? undefined : p} onClick={() => (i === list.length - 1 ? edit() : go(p))}>
						{i === 0 ? titleOf(p, places) : baseName(p)}
					</button>
				</Fragment>
			))}
		</div>
	);
}

function PathField({ path, places, done }: { path: string; places: Places; done: (path: string | null) => void }) {
	const ref = useRef<HTMLInputElement>(null);
	useEffect(() => { ref.current!.focus(); ref.current!.select(); }, []);
	return (
		<input ref={ref} type="text" defaultValue={path.startsWith("/") ? path : "/"} aria-label="Path" spellCheck={false} autoComplete="off" autoCapitalize="off" className="files-path field"
			onBlur={() => done(null)}
			onKeyDown={(e) => {
				if (e.nativeEvent.isComposing || (e.key !== "Enter" && e.key !== "Escape")) return;
				e.preventDefault();
				e.stopPropagation();
				done(e.key === "Enter" && e.currentTarget.value.trim() ? resolvePath(e.currentTarget.value.trim(), path.startsWith("/") ? path : "/", places.home) : null);
			}} />
	);
}

function Status({ ready, path, entries, selected }: { pane: Pane; ready: boolean; path: string; entries: readonly FileEntry[]; selected: ReadonlySet<string> }) {
	const { jobs } = useSyncExternalStore(busy$.subscribe, busy$.get);
	const [space, setSpace] = useState<number | null>(null);
	useEffect(() => {
		if (!ready || !path.startsWith("/")) { setSpace(null); return; }
		let on = true;
		diskSpace(guest(), path).then((d) => { if (on) setSpace(d?.free ?? null); }, () => {});
		return () => { on = false; };
	}, [ready, path, entries]);
	const picked = entries.filter((e) => selected.has(e.path)), bytes = picked.reduce((n, e) => n + (e.kind === "file" ? e.size : 0), 0);
	const only = picked.length === 1 ? picked[0]! : null;
	return (
		<div className="files-status">
			<span role="status">
				{jobs.length ? <span className="files-busy">{jobs[jobs.length - 1]}…</span>
					: only ? `"${only.label ?? only.name}" selected${only.kind === "file" ? ` (${fmtBytes(only.size)})` : ""}`
					: picked.length ? `${plural(picked.length, "item")} selected${bytes ? ` (${fmtBytes(bytes)})` : ""}` : plural(entries.length, "item")}
			</span>
			{space !== null && <span>{fmtBytes(space)} free</span>}
		</div>
	);
}
