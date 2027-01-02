// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Pooya Parsa <pooya@pi0.io>
// The desktop's icons: a few places (Home, Applications, Trash; a desktop
// theme may have its own, themes/types.ts DesktopIcons) and the files of the
// guest's desktop folder (~/Desktop, or what xdg-user-dirs says), .desktop
// launchers among them by their names and icons. It is the Files windows'
// view (FileView.tsx) on the wallpaper, in Workspace.tsx under every window;
// not in compact mode, where a window always covers it.
// - The places show whatever the system's state; the files once it runs.
//   The folder is made when something first goes in it.
// - The bare desktop's menu (DesktopMenu.tsx) has New Folder, Paste and the
//   switch that hides the icons (kw.desk-icons, deskicons.ts).
import { useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import type { FileEntry, FileSystem } from "../../core/index.ts";
import { setDesktopPane, useDeskIcons } from "../../files/desktop.ts";
import { NOT_FOUND, GuestFileError } from "../../files/guest.ts";
import { APPS, createPane, filesReady, guestFs, loadPlaces, places$, trashDir, watchPane } from "../../files/service.ts";
import { openFiles } from "../../files/window.ts";
import { useStore } from "../../store.ts";
import { FolderArt, TrashArt } from "./FileIcon.tsx";
import { FileView } from "./FileView.tsx";

/** An icon of the desktop that is not a file. */
export interface DesktopPlace {
	id: string;
	label: string;
	icon: (size: number) => ReactNode;
	/** Its tooltip. */
	tip: string;
	open: () => void;
}

const place = (path: () => string | undefined) => () => openFiles(path());
export const DESKTOP_PLACES: DesktopPlace[] = [
	{ id: "home", label: "Home", tip: "Your files in the guest", icon: (size) => <FolderArt size={size} sign="home" />, open: place(() => places$.get().places?.home) },
	{ id: "apps", label: "Applications", tip: "The applications installed in the guest", icon: (size) => <FolderArt size={size} sign="apps" />, open: place(() => APPS) },
	{ id: "trash", label: "Trash", tip: "Deleted files", icon: (size) => <TrashArt size={size} />, open: place(() => { const p = places$.get().places; return p ? trashDir(p) : undefined; }) },
];

/** `places`: shown first; `tip`: a theme's own tooltips (attributes), in place of title. */
export function DesktopFiles({ places = DESKTOP_PLACES, tip }: { places?: DesktopPlace[]; tip?: (text: string) => Record<string, string> }) {
	const on = useDeskIcons();
	return on ? <Icons places={places} tip={tip} /> : null;
}

function Icons({ places, tip }: { places: DesktopPlace[]; tip?: (text: string) => Record<string, string> }) {
	const ready = useStore((s) => filesReady(s));
	const dir = useSyncExternalStore(places$.subscribe, places$.get).places?.desktop;
	const [surface, setSurface] = useState<HTMLElement | null>(null);
	useEffect(() => setSurface(document.getElementById("workspace")), []);
	const pane = useMemo(() => {
		const fixed = places.map((p): FileEntry => ({ name: p.id, path: `place:${p.id}`, label: p.label, kind: "other", link: false, size: 0, mtime: 0, mode: 0, owner: "", group: "", exec: false, fixed: true, open: p.open }));
		const fs: FileSystem = {
			async list(path, signal) {
				if (!filesReady() || !path.startsWith("/")) return fixed;
				try {
					return [...fixed, ...await guestFs.list(path, signal)];
				} catch (e) {
					if (e instanceof GuestFileError && e.code === NOT_FOUND) return fixed;
					throw e;
				}
			},
		};
		return createPane(dir ?? "", { desktop: true, fs, shown: () => true });
	}, [places, dir]);
	useEffect(() => {
		setDesktopPane(pane);
		const stop = watchPane(pane);
		return () => { stop(); setDesktopPane(null); };
	}, [pane]);
	useEffect(() => {
		if (ready && !dir) void loadPlaces().catch(() => {});
		void pane.view.refresh();
	}, [ready, pane]);
	const by = useMemo(() => new Map(places.map((p) => [`place:${p.id}`, p])), [places]);
	const text = (e: FileEntry) => by.get(e.path)?.tip ?? (e.app?.comment || (e.label ?? e.name));
	return <FileView pane={pane} layout="desk" label="Desktop" surface={surface} icon={(e, size) => by.get(e.path)?.icon(size) ?? null} tip={(e) => (tip ? tip(text(e)) : { title: text(e) })} />;
}
