// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The side panel (bench.css .b-side), the rail's panels in one host: Phones (This phone while Android runs), Files, Debug,
// AI, Internet and Settings, each a region with a head (its name, Close) and its body. Every panel stays mounted from the
// first paint (android.ts takes ids in them at its load and at the machine's start); the one open is data-on, the
// others are inert and not shown. Close, or Esc in the panel, closes it and gives the focus to its rail button. On a
// wide page the panel pushes the stage or lies over its edge (#android's data-side); in the phone layout it is a sheet.
import type { KeyboardEvent, ReactNode } from "react";
import { flushSync } from "react-dom";
import { panelShown, uiPanel, useAndroidUi } from "../../android-ui.ts";
import { CLOSE_LABEL, RAIL_NAMES, SIDE_LABEL, THIS_PHONE } from "../../wasmdroid-text.ts";
import { AgentPanel } from "./AgentPanel.tsx";
import { DebugPanel } from "./DebugPanel.tsx";
import { FilesPanel } from "./FilesPanel.tsx";
import { NetPanel } from "./NetPanel.tsx";
import { PhonesPanel } from "./PhonesPanel.tsx";
import type { RailPanel } from "./Rail.tsx";
import { SettingsPanel } from "./SettingsPanel.tsx";

/** Closes the open panel, then focuses the rail button `back` that opens it (flushSync: the panel is inert first). */
function closePanel(back: string) {
	flushSync(() => uiPanel(null));
	document.getElementById(back)?.focus({ preventScroll: true });
}

/** A panel: `id` its region, `back` its rail button; `close` the class its Close keeps for a script that finds it. */
function Panel({ id, back, p, name, close = "", children }: { id: string; back: string; p: RailPanel; name: string; close?: string; children: ReactNode }) {
	const on = useAndroidUi((s) => panelShown(s) === p);
	const keys = (e: KeyboardEvent) => {
		if (e.key !== "Escape" || e.defaultPrevented) return;
		e.preventDefault();
		closePanel(back);
	};
	return (
		<section id={id} className="b-panel" role="region" aria-label={name} data-on={on || undefined} inert={!on} onKeyDown={keys}>
			<div className="b-panel-head">
				<h2>{name}</h2>
				<button type="button" className={`b-btn small b-panel-close ${close}`} onClick={() => closePanel(back)}>{CLOSE_LABEL}</button>
			</div>
			<div className="b-panel-body">{children}</div>
		</section>
	);
}

export function SidePanel() {
	const running = useAndroidUi((s) => s.phase === "phone");
	return (
		<aside id="android-side" className="b-side" aria-label={SIDE_LABEL}>
			<Panel id="phones-panel" back="rail-phones" p="phones" name={running ? THIS_PHONE : RAIL_NAMES.phones} close="ph-close"><PhonesPanel /></Panel>
			<Panel id="files-panel" back="row-files" p="files" name={RAIL_NAMES.files}><FilesPanel /></Panel>
			<Panel id="debug-panel" back="row-debug" p="debug" name={RAIL_NAMES.debug} close="dbg-close"><DebugPanel /></Panel>
			{/* agent-badge.ts panelFocus finds the AI panel's Close by .ai-close. */}
			<Panel id="ai-panel" back="row-ai" p="ai" name={RAIL_NAMES.ai} close="dbg-close ai-close"><AgentPanel /></Panel>
			<Panel id="net-panel" back="rail-net" p="net" name={RAIL_NAMES.net}><NetPanel /></Panel>
			<Panel id="android-settings" back="settings" p="settings" name={RAIL_NAMES.settings}><SettingsPanel /></Panel>
		</aside>
	);
}
