// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Pooya Parsa <pooya@pi0.io>
// The desktop's icons of the theme: the page's own
// (components/files/DesktopFiles.tsx: the files of the guest's desktop
// folder), after this theme's places: My Files, Applications, System (the
// machine), the console's Terminal window, Settings, the Docs and the
// Recycle Bin. Each has a classic tooltip (tip.ts); theme.css draws the
// labels and the selection the classic way.
import { useLayoutEffect, useRef } from "react";
import { DESKTOP_PLACES, DesktopFiles, type DesktopPlace } from "../../components/files/DesktopFiles.tsx";
import { openDocs } from "../../docs.ts";
import { openSection, openSettings } from "../../sysapps.ts";
import { CONSOLE_WIN } from "../../termtabs.ts";
import { showWindow } from "../../winmenu.tsx";
import { Glyph, type GlyphName } from "./icons.tsx";
import { useTips } from "./tip.ts";

const glyph = (name: GlyphName) => () => <Glyph name={name} size={32} />;
const own = (id: string): DesktopPlace => DESKTOP_PLACES.find((p) => p.id === id)!;

const PLACES: DesktopPlace[] = [
	{ ...own("home"), label: "My Files", icon: glyph("folder32") },
	{ ...own("apps"), icon: glyph("programs") },
	{ id: "system", label: "System", icon: glyph("computer"), tip: "The machine: its state, resources, processes and the boot", open: () => openSection("status") },
	{ id: "console", label: "Console", icon: glyph("terminal"), tip: "The console's Terminal window", open: () => showWindow(CONSOLE_WIN) },
	{ id: "settings", label: "Settings", icon: glyph("settings"), tip: "The page's settings: boot options, storage, network, devices, the desktop", open: openSettings },
	{ id: "docs", label: "Docs", icon: glyph("help"), tip: "The unkernel documentation", open: openDocs },
	{ ...own("trash"), label: "Recycle Bin", icon: () => own("trash").icon(32) },
];
const tip = (text: string) => ({ "data-tip": text });

export function DesktopIcons() {
	const root = useRef<HTMLElement | null>(null);
	// (The layer itself is the view's: the tips listen on the workspace's.)
	useLayoutEffect(() => { root.current = document.getElementById("workspace"); }, []);
	useTips(root);
	return <DesktopFiles places={PLACES} tip={tip} />;
}
