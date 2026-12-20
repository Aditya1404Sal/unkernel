// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The Debug panel (#debug-panel) in the side column: its head (the bug, the tabs, Close) and the shown tab's pane (TABS);
// always rendered, inert while hidden (data-on marks it shown); Close gives the focus back to the tile.
import { useId, useState, type ComponentType, type KeyboardEvent } from "react";
import { debugOff, debugShown, phoneDebugOf, statusApi, uiDebugOpen, uiDebugTab, useAndroidUi, type DebugTab } from "../../android-ui.ts";
import { CLOSE_LABEL, DEBUG_LABEL, DEBUG_TABS, STATUS_BUSY, STATUS_LABEL, STATUS_TIP } from "../../wasmdroid-text.ts";
import { BugIcon } from "../icons.tsx";
import { AdbPane } from "./AdbPane.tsx";
import { CrashesPane } from "./CrashesPane.tsx";
import { DevicePane } from "./DevicePane.tsx";
import { LogPane } from "./LogPane.tsx";

/** The tabs that have a pane, in their order: a tab comes with its line here. */
const TABS: readonly (readonly [DebugTab, ComponentType])[] = [
	["crashes", CrashesPane],
	["log", LogPane],
	["adb", AdbPane],
	["device", DevicePane],
];

/** Closes the panel; the focus goes back to the tile (the page's own scroll stays where the column puts it). */
const close = () => {
	uiDebugOpen(false);
	document.getElementById("row-debug")?.focus({ preventScroll: true });
};

export function DebugPanel() {
	const shown = useAndroidUi(debugShown);
	const tab = useAndroidUi((s) => s.debug.tab);
	const crashes = useAndroidUi((s) => phoneDebugOf(s).crashes.length);
	const off = useAndroidUi((s) => debugOff(s) || s.saving);
	const [busy, setBusy] = useState(false);
	const base = useId();
	const tabId = (t: DebugTab) => `${base}tab-${t}`;
	const paneId = base + "pane";
	const at = Math.max(0, TABS.findIndex(([t]) => t === tab));
	const [cur, Pane] = TABS[at]!;
	// Arrows, Home and End move along the tabs and show the one they reach.
	const keys = (e: KeyboardEvent) => {
		const n = TABS.length;
		const to = { ArrowRight: (at + 1) % n, ArrowLeft: (at + n - 1) % n, Home: 0, End: n - 1 }[e.key];
		if (to === undefined) return;
		e.preventDefault();
		const t = TABS[to]![0];
		uiDebugTab(t);
		document.getElementById(tabId(t))?.focus();
	};
	const download = () => {
		setBusy(true);
		void (statusApi()?.download() ?? Promise.resolve()).then(() => setBusy(false), () => setBusy(false));
	};
	return (
		<section id="debug-panel" className="dbg" role="region" aria-label={DEBUG_LABEL} data-on={shown || undefined} inert={!shown}>
			<div className="dbg-head">
				<h2><BugIcon size={15} />{DEBUG_LABEL}</h2>
				<div role="tablist" aria-label={DEBUG_LABEL} className="android-seg dbg-tabs" onKeyDown={keys}>
					{TABS.map(([t]) => (
						<button key={t} id={tabId(t)} type="button" role="tab" className="android-seg-item" data-tab={t} aria-selected={t === cur}
							aria-controls={t === cur ? paneId : undefined} tabIndex={t === cur ? 0 : -1} onClick={() => uiDebugTab(t)}>
							{DEBUG_TABS[t]}{t === "crashes" && crashes > 0 && <> <span className="dbg-tab-n">({crashes})</span></>}
						</button>
					))}
				</div>
				<button type="button" className="cc-link dbg-statusfile" title={STATUS_TIP} disabled={busy || off} onClick={download}>{busy ? STATUS_BUSY : STATUS_LABEL}</button>
				<button type="button" className="cc-link dbg-close" onClick={close}>{CLOSE_LABEL}</button>
			</div>
			<div className="dbg-body">
				<div id={paneId} className="dbg-pane" role="tabpanel" aria-labelledby={tabId(cur)} data-pane={cur}><Pane /></div>
			</div>
		</section>
	);
}
