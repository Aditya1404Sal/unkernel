// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// A bottom tab's count beside its name, in the tab row (BottomPanel.tsx) and a sheet's head (SidePanel.tsx): red for
// unseen crashes, plain for running transfers (bench.css .b-tab-n). Nothing at zero.
import type { BottomTab } from "../../android-ui.ts";

export function TabCount({ t, n }: { t: BottomTab; n: number }) {
	if (n <= 0) return null;
	return <span className="b-tab-n" data-tone={t === "transfers" ? "plain" : undefined} aria-hidden="true">{n}</span>;
}
