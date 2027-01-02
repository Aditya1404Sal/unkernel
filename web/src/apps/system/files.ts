// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Pooya Parsa <pooya@pi0.io>
// Files (files/window.ts, components/files/): the guest's files in a window,
// opened or brought to the front. Pinned in the Dock by default (wm.ts). Its
// name and chrome icon are its windows' (files/window.ts FILES).
import { FilesIcon } from "../../components/icons.tsx";
import { showFiles } from "../../files/window.ts";
import type { PageApp } from "../types.ts";

export default {
	kind: "page",
	// (Written out: the windows' modules lead back to the apps' registry, so FILES may not be there yet.)
	id: "files", title: "Files", glyph: FilesIcon,
	desc: "Browse the guest's files, open them and its applications",
	win: "files",
	// A folder.
	icon: { svg: '<path d="M2.5 6.5A2 2 0 0 1 4.5 4.5h4.6a2 2 0 0 1 1.5.7l1.1 1.3h7.8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-15a2 2 0 0 1-2-2Z"/>' },
	colors: ["#4aa3f5", "#1d5fc4"],
	open: () => showFiles(),
} satisfies PageApp;
