// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Pooya Parsa <pooya@pi0.io>
// The desktop's icons (components/files/DesktopFiles.tsx) for the rest of
// the page: whether they show (kw.desk-icons, "0": hidden; the bare
// desktop's menu changes it), and their pane, for that menu.
import { useSyncExternalStore } from "react";
import { store } from "../prefs.ts";
import { createStore } from "../store.ts";
import type { Pane } from "./service.ts";

const $ = createStore<{ on: boolean }>({ on: store("desk-icons") !== "0" });
export const deskIcons = (): boolean => $.get().on;
export const useDeskIcons = (): boolean => useSyncExternalStore($.subscribe, deskIcons);
export function toggleDeskIcons(): void {
	const on = !$.get().on;
	$.set({ on });
	store("desk-icons", on ? "1" : "0");
}

let pane: Pane | null = null;
/** The desktop's pane while its icons show on the guest's folder, else null. */
export const desktopPane = (): Pane | null => (pane?.view.state$.get().path.startsWith("/") ? pane : null);
export const setDesktopPane = (p: Pane | null): void => { pane = p; };
