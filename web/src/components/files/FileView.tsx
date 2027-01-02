// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Pooya Parsa <pooya@pi0.io>
// The files of a pane (files/service.ts), drawn and worked with: the Files
// windows' content (FilesApp.tsx) and the desktop's icons (DesktopFiles.tsx)
// are both this.
// - layout: "grid" (icons in rows), "list" (a row per file, its columns'
//   heads sort) or "desk" (icons in columns from the top left, over the
//   wallpaper: it takes the pointer only on an icon, and the bare desktop's
//   presses through `surface`).
// - Mouse: a press selects (Ctrl adds, Shift takes the range), a double
//   click opens, a drag from no file draws a box that selects, a drag of
//   files is files/dnd.ts's, a right click is the menu (menu.tsx).
//   Touch: a tap opens, a long press selects and opens the menu.
// - Keys, with the focus on the view (one tab stop, aria-activedescendant on
//   the cursor's file): arrows, Home, End, Page Up and Down (Shift extends),
//   typed letters go to a name; Enter opens, F2 renames, Delete trashes
//   (Shift: for good), Ctrl (⌘) C, X, V, A, Alt-Enter properties, Esc
//   clears, the Menu key the menu.
// - A file being renamed (pane.ui$) has a field in place of its name.
import { useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore, type KeyboardEvent, type MouseEvent, type PointerEvent, type ReactNode } from "react";
import { describe, stemEnd, type FileEntry, type SortKey } from "../../core/index.ts";
import { copySelection, finishRename, paste, remove, startRename } from "../../files/actions.ts";
import { startDrag } from "../../files/dnd.ts";
import { openEntries, properties$ } from "../../files/open.ts";
import { clipboard, files, keepSort, type Pane } from "../../files/service.ts";
import { fmtBytes } from "../../format.ts";
import { useLongPress } from "../../hooks.ts";
import { APPLE } from "../../wm.ts";
import { Menu, type MenuEntry } from "../Menu.tsx";
import { FileIcon } from "./FileIcon.tsx";
import { folderMenu, selectionMenu } from "./menu.tsx";
import "./files.css";

export type Layout = "grid" | "list" | "desk";
/** How long typed letters count as one name. */
const TYPE_MS = 900;
const ICON: Record<Layout, number> = { grid: 52, list: 20, desk: 48 };

const today = new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit" });
const older = new Intl.DateTimeFormat(undefined, { year: "numeric", month: "short", day: "numeric" });
export const fmtWhen = (t: number): string => (!t ? "" : new Date(t).toDateString() === new Date().toDateString() ? today.format(t) : older.format(t));

/** Where a menu is open: its place, and its items. */
interface MenuAt { at: DOMRect; items: MenuEntry[] }

const COLUMNS: { key: SortKey; label: string }[] = [{ key: "name", label: "Name" }, { key: "size", label: "Size" }, { key: "kind", label: "Kind" }, { key: "mtime", label: "Modified" }];

export function FileView({ pane, layout, label, dropDir, surface, icon, tip, empty, selectAll }: {
	pane: Pane;
	layout: Layout;
	/** Its accessible name. */
	label: string;
	/** Drops on no folder go here (a path), if anywhere. */
	dropDir?: string;
	/** "desk": the element whose bare presses are the view's. */
	surface?: HTMLElement | null;
	/** An entry's picture, where it is not the usual one. */
	icon?: (e: FileEntry, size: number) => ReactNode | null;
	/** An entry's tooltip: attributes for its element. */
	tip?: (e: FileEntry) => Record<string, string>;
	/** Shown when there is nothing to. */
	empty?: ReactNode;
	/** Ctrl-A selects here, rather than start a shortcut (focus.ts selectsAll()). */
	selectAll?: boolean;
}) {
	const { view } = pane;
	const s = useSyncExternalStore(view.state$.subscribe, view.state$.get);
	const { renaming } = useSyncExternalStore(pane.ui$.subscribe, pane.ui$.get);
	const clip = useSyncExternalStore(clipboard.state$.subscribe, clipboard.state$.get);
	const root = useRef<HTMLDivElement>(null);
	const vid = useId();
	const typed = useRef({ text: "", at: 0 });
	const touch = useRef(false);
	const [menu, setMenu] = useState<MenuAt | null>(null);
	const [band, setBand] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
	const desk = layout === "desk";

	const items = () => [...(root.current?.querySelectorAll<HTMLElement>("[data-path]") ?? [])];
	const pathAt = (t: EventTarget | null): string | null => (t instanceof Element ? t.closest("[data-path]")?.getAttribute("data-path") ?? null : null);
	const openAll = () => void openEntries(view.selection(), pane);

	// The cursor's file in sight, after a key moved it or a refresh selected it.
	useLayoutEffect(() => {
		if (desk || s.cursor === null) return;
		items().find((el) => el.dataset.path === s.cursor)?.scrollIntoView({ block: "nearest" });
	}, [s.cursor, s.entries]);

	const showMenu = (x: number, y: number, path: string | null) => {
		root.current?.focus({ preventScroll: true });
		if (path === null) { view.clear(); setMenu({ at: new DOMRect(x, y, 0, 0), items: folderMenu(pane) }); return; }
		if (!view.state$.get().selected.has(path)) view.select(path);
		setMenu({ at: new DOMRect(x, y, 0, 0), items: selectionMenu(pane) });
	};
	const long = useLongPress((at) => {
		const el = document.elementFromPoint(at.x, at.y);
		if (root.current?.contains(el)) showMenu(at.x, at.y, pathAt(el));
	});

	/** A box drawn from a press on no file: it selects what it touches (with `add`: and keeps the rest). */
	const startBand = (e: { clientX: number; clientY: number }, add: boolean) => {
		const el = root.current!;
		const point = (x: number, y: number) => { const r = el.getBoundingClientRect(); return { x: x - r.left + el.scrollLeft, y: y - r.top + el.scrollTop }; };
		const from = point(e.clientX, e.clientY), before = add ? [...view.state$.get().selected] : [];
		const boxes = items().map((i) => { const r = i.getBoundingClientRect(), p = point(r.left, r.top); return { path: i.dataset.path!, x: p.x, y: p.y, r: p.x + r.width, b: p.y + r.height }; });
		if (!add) view.clear();
		let moved = false;
		const move = (ev: globalThis.PointerEvent) => {
			const to = point(ev.clientX, ev.clientY);
			if (!moved && Math.hypot(to.x - from.x, to.y - from.y) < 4) return;
			moved = true;
			const x = Math.max(0, Math.min(from.x, to.x)), y = Math.max(0, Math.min(from.y, to.y));
			const r = Math.min(Math.max(from.x, to.x), el.scrollWidth), b = Math.min(Math.max(from.y, to.y), el.scrollHeight);
			setBand({ x, y, w: r - x, h: b - y });
			view.selectPaths([...before, ...boxes.filter((i) => i.x < r && i.r > x && i.y < b && i.b > y).map((i) => i.path)]);
			const box = el.getBoundingClientRect();
			if (!desk) el.scrollTop += ev.clientY > box.bottom - 12 ? 12 : ev.clientY < box.top + 12 ? -12 : 0;
		};
		const end = () => {
			setBand(null);
			removeEventListener("pointermove", move);
			removeEventListener("pointerup", end);
			removeEventListener("pointercancel", end);
		};
		addEventListener("pointermove", move);
		addEventListener("pointerup", end);
		addEventListener("pointercancel", end);
	};

	// The bare desktop's presses: clear, or a box.
	useEffect(() => {
		if (!surface) return;
		const down = (e: globalThis.PointerEvent) => {
			if (e.target !== surface && e.target !== surface.parentElement) return;
			const add = e.ctrlKey || e.metaKey || e.shiftKey;
			if (e.pointerType === "mouse" && e.button === 0) startBand(e, add);
			else if (!add) view.clear();
		};
		const over = surface.parentElement ?? surface;
		over.addEventListener("pointerdown", down);
		return () => over.removeEventListener("pointerdown", down);
	}, [surface, pane]);

	const onDown = (e: PointerEvent<HTMLDivElement>) => {
		touch.current = e.pointerType !== "mouse";
		long.handlers.onPointerDown(e);
		if (e.target instanceof Element && e.target.closest("input, button, a")) return;
		root.current?.focus({ preventScroll: true });
		if (touch.current) return;
		const path = pathAt(e.target), mod = APPLE ? e.metaKey : e.ctrlKey;
		if (path === null) { if (e.button === 0) startBand(e, mod || e.shiftKey); return; }
		if (e.shiftKey) view.select(path, "range");
		else if (mod && e.button === 0) view.select(path, "toggle");
		// A press on a selected one may start a drag of them all: it stays until the click.
		else if (!s.selected.has(path)) view.select(path);
	};
	const onClick = (e: MouseEvent<HTMLDivElement>) => {
		if (long.consumed()) return;
		if (e.target instanceof Element && e.target.closest("input, button, a")) return;
		const path = pathAt(e.target);
		if (touch.current) {
			if (path === null) { view.clear(); return; }
			view.select(path);
			openAll();
		} else if (path !== null && !e.shiftKey && !(APPLE ? e.metaKey : e.ctrlKey) && e.detail === 1) view.select(path);
	};

	const key = (e: KeyboardEvent<HTMLDivElement>) => {
		if (e.target !== e.currentTarget) return;
		const mod = APPLE ? e.metaKey : e.ctrlKey, count = s.entries.length;
		const i = s.entries.findIndex((x) => x.path === s.cursor);
		/** A line's length across the way the files go. */
		const line = () => {
			const at = items().map((el) => (desk ? el.offsetLeft : el.offsetTop));
			const n = at.findIndex((v) => v !== at[0]);
			return n < 0 ? Math.max(1, at.length) : n;
		};
		const go = (by: number) => {
			if (Math.abs(by) > 1 && Number.isFinite(by) && i >= 0 && (i + by < 0 || (i + by >= count && Math.floor(i / by) === Math.floor((count - 1) / by)))) return;
			view.step(by, e.shiftKey);
		};
		const page = () => Math.max(1, Math.floor((root.current!.clientHeight / (items()[0]?.offsetHeight || 1)))) * (layout === "grid" ? line() : 1);
		if (mod && !e.altKey && !e.shiftKey) {
			switch (e.key.toLowerCase()) {
				case "a": view.selectAll(); break;
				case "c": copySelection(pane, "copy"); break;
				case "x": copySelection(pane, "cut"); break;
				case "v": void paste(pane); break;
				default: return;
			}
		} else if (mod) return;
		else if (e.altKey) {
			const [one] = files(view.selection());
			if (e.key !== "Enter" || !one) return;
			properties$.set({ entry: one });
		} else {
			switch (e.key) {
				case "ArrowDown": go(layout === "grid" ? line() : 1); break;
				case "ArrowUp": go(layout === "grid" ? -line() : -1); break;
				case "ArrowRight": if (layout === "list") return; go(desk ? line() : 1); break;
				case "ArrowLeft": if (layout === "list") return; go(desk ? -line() : -1); break;
				case "Home": go(-Infinity); break;
				case "End": go(Infinity); break;
				case "PageDown": view.step(page(), e.shiftKey); break;
				case "PageUp": view.step(-page(), e.shiftKey); break;
				case "Enter": if (!e.repeat) openAll(); break;
				case "F2": startRename(pane); break;
				case "Delete": void remove(pane, e.shiftKey); break;
				case "Escape": if (!s.selected.size) return; view.clear(); break;
				case "ContextMenu": case "F10": {
					if (e.key === "F10" && !e.shiftKey) return;
					const r = (items().find((el) => el.dataset.path === s.cursor) ?? root.current!).getBoundingClientRect();
					showMenu(r.left + Math.min(40, r.width / 2), r.top + Math.min(40, r.height / 2), s.selected.size ? s.cursor ?? [...s.selected][0]! : null);
					break;
				}
				default: {
					if (e.key.length !== 1) return;
					const t = typed.current, text = e.timeStamp - t.at < TYPE_MS ? t.text + e.key : e.key;
					typed.current = { text, at: e.timeStamp };
					// (A repeated letter goes through the names that start with it.)
					view.typeAhead(/^(.)\1+$/u.test(text) ? e.key : text);
				}
			}
		}
		e.preventDefault();
		e.stopPropagation();
	};

	const cut = new Set(clip.op === "cut" ? clip.paths : []);
	const cursorAt = s.entries.findIndex((e) => e.path === s.cursor);
	const uid = (i: number) => `${vid}-${i}`;
	return (
		<>
			<div ref={root} id={desk ? "desk-files" : undefined} role="listbox" aria-label={label} aria-multiselectable="true" tabIndex={0} aria-activedescendant={cursorAt >= 0 ? uid(cursorAt) : undefined}
				data-layout={layout} data-drop-dir={dropDir} data-select-all={selectAll || undefined} className={`files files-view ${desk ? "files-desk" : ""}`}
				{...long.handlers} onPointerDown={onDown} onClick={onClick} onKeyDown={key}
				onDoubleClick={(e) => { if (!touch.current && pathAt(e.target) !== null && !(e.target as Element).closest("input")) openAll(); }}
				onContextMenu={(e) => {
					if ((e.target as Element).closest("input")) return;
					e.preventDefault();
					e.stopPropagation();
					if (!long.context()) showMenu(e.clientX, e.clientY, pathAt(e.target));
				}}
				onDragStart={(e) => {
					const path = pathAt(e.target);
					const es = files(view.selection());
					if (path === null || touch.current || !es.some((x) => x.path === path)) { e.preventDefault(); return; }
					startDrag(e.dataTransfer, es.map((x) => x.path), s.path);
				}}>
				{layout === "list" && s.entries.length > 0 && (
					<div className="files-head" role="presentation">
						{COLUMNS.map((c) => (
							<button key={c.key} type="button" tabIndex={-1} data-col={c.key} aria-label={`Sort by ${c.label.toLowerCase()}`}
								onClick={() => { const sort = { key: c.key, desc: s.sort.key === c.key && !s.sort.desc }; view.setSort(sort); keepSort(sort); }}>
								{c.label}{s.sort.key === c.key && <span aria-hidden="true">{s.sort.desc ? " ↓" : " ↑"}</span>}
							</button>
						))}
					</div>
				)}
				{s.entries.map((e, i) => (
					<div key={e.path} id={uid(i)} role="option" aria-selected={s.selected.has(e.path)} data-path={e.path} data-cursor={e.path === s.cursor || undefined} data-cut={cut.has(e.path) || undefined}
						data-drop-dir={e.kind === "dir" && !e.fixed ? e.path : undefined} draggable={!e.fixed && renaming !== e.path} className="files-item"
						{...(tip ? tip(e) : layout === "list" ? {} : { title: e.label ?? e.name })}>
						<span className="files-pic">{icon?.(e, ICON[layout]) ?? <FileIcon entry={e} size={ICON[layout]} />}</span>
						{renaming === e.path ? <NameField entry={e} done={(n) => { void finishRename(pane, e, n); root.current?.focus({ preventScroll: true }); }} /> : <span className="files-name">{e.label ?? e.name}</span>}
						{layout === "list" && <>
							<span className="files-size">{e.kind === "file" ? fmtBytes(e.size) : ""}</span>
							<span className="files-kind">{e.app ? e.app.comment || "Application" : describe(e)}</span>
							<span className="files-when">{fmtWhen(e.mtime)}</span>
						</>}
					</div>
				))}
				{!s.entries.length && empty}
				{band && <div className="files-band" style={{ left: band.x, top: band.y, width: band.w, height: band.h }} />}
			</div>
			{menu && <Menu label={label} items={menu.items} anchor={menu.at} point onClose={(how) => { setMenu(null); if (how !== "away") root.current?.focus({ preventScroll: true }); }} />}
		</>
	);
}

/** The name being edited, its stem selected: Enter or leaving it takes it, Esc does not (null). */
function NameField({ entry: e, done }: { entry: FileEntry; done: (name: string | null) => void }) {
	const ref = useRef<HTMLInputElement>(null);
	const over = useRef(false);
	const end = (name: string | null) => { if (!over.current) { over.current = true; done(name); } };
	useEffect(() => {
		const el = ref.current!;
		el.focus({ preventScroll: true });
		el.setSelectionRange(0, e.kind === "dir" ? e.name.length : stemEnd(e.name));
	}, []);
	return (
		<input ref={ref} defaultValue={e.name} aria-label="Name" spellCheck={false} autoComplete="off" autoCapitalize="off" className="files-rename field"
			onBlur={(ev) => end(ev.currentTarget.value)}
			onKeyDown={(ev) => {
				ev.stopPropagation();
				if (ev.nativeEvent.isComposing) return;
				if (ev.key === "Enter") end(ev.currentTarget.value);
				else if (ev.key === "Escape") end(null);
			}} />
	);
}
