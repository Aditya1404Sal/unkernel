// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The side panel (bench.css .b-side): every rail panel mounted, the open one data-on, the rest inert; Close or Esc
// gives the focus to its rail button; a head may hold tools before Close. Wide, it pushes the stage or lies over it
// (data-side); stacked, it is a sheet.
import type { KeyboardEvent, ReactNode } from "react";
import { flushSync } from "react-dom";
import { panelShown, uiPanel, useAndroidUi } from "../../android-ui.ts";
import { isField, isToggle } from "../../focus.ts";
import { CLOSE_LABEL, RAIL_NAMES, SIDE_LABEL, THIS_PHONE } from "../../wasmdroid-text.ts";
import { AgentPanel } from "./AgentPanel.tsx";
import { DebugPanel } from "./DebugPanel.tsx";
import { FilesPanel, FilesTools } from "./FilesPanel.tsx";
import { NetPanel } from "./NetPanel.tsx";
import { PhonesPanel } from "./PhonesPanel.tsx";
import type { RailPanel } from "./Rail.tsx";
import { SettingsPanel } from "./SettingsPanel.tsx";

/** Closes the open panel, then focuses the rail button `back` that opens it (flushSync: the panel is inert first). */
function closePanel(back: string) {
	flushSync(() => uiPanel(null));
	document.getElementById(back)?.focus({ preventScroll: true });
}

/** A select: closed, Esc means nothing to it (open, its list takes Esc and the page never sees it). */
const isSelect = (t: EventTarget | null) => typeof (t as Element | null)?.closest === "function" && !!(t as Element).closest("select");
/** Esc closes the open panel, but not from a text field (a search field clears, a name edit cancels) or once a part took it; a radio's, checkbox's or select's does. */
export const escCloses = (e: { key: string; defaultPrevented: boolean; target: EventTarget | null }) =>
	e.key === "Escape" && !e.defaultPrevented && (!isField(e.target) || isToggle(e.target) || isSelect(e.target));

/** A panel: `id` its region, `back` its rail button; `close` the class its Close keeps for a script that finds it; `tools` in its head before Close. */
function Panel({ id, back, p, name, close = "", tools, children }: { id: string; back: string; p: RailPanel; name: string; close?: string; tools?: ReactNode; children: ReactNode }) {
	const on = useAndroidUi((s) => panelShown(s) === p);
	const keys = (e: KeyboardEvent) => {
		if (!escCloses(e)) return;
		e.preventDefault();
		closePanel(back);
	};
	return (
		<section id={id} className="b-panel" role="region" aria-label={name} data-on={on || undefined} inert={!on} onKeyDown={keys}>
			<div className="b-panel-head">
				<h2>{name}</h2>
				{tools}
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
			<Panel id="files-panel" back="row-files" p="files" name={RAIL_NAMES.files} tools={<FilesTools />}><FilesPanel /></Panel>
			<Panel id="debug-panel" back="row-debug" p="debug" name={RAIL_NAMES.debug} close="dbg-close"><DebugPanel /></Panel>
			{/* agent-badge.ts panelFocus finds the AI panel's Close by .ai-close. */}
			<Panel id="ai-panel" back="row-ai" p="ai" name={RAIL_NAMES.ai} close="dbg-close ai-close"><AgentPanel /></Panel>
			<Panel id="net-panel" back="rail-net" p="net" name={RAIL_NAMES.net}><NetPanel /></Panel>
			<Panel id="android-settings" back="settings" p="settings" name={RAIL_NAMES.settings}><SettingsPanel /></Panel>
		</aside>
	);
}
