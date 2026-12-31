// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The side panel (bench.css .b-side): every rail panel mounted, the open one data-on, the rest inert; Close or Esc
// gives the focus to its rail button; a head may hold tools before Close. Wide, it pushes the stage or lies over it
// (data-side), and the handle on its right edge (Splitter.tsx) sizes it. In the phone layout it is a sheet (Sheet.tsx)
// opened from the tab bar, whose item then takes the focus; a panel's head holds the bottom tabs it opens there, and
// Settings is More, with its own rows first and the legal line.
import type { KeyboardEvent, ReactNode } from "react";
import { flushSync } from "react-dom";
import { PANEL_W_MIN } from "../../android-layout.ts";
import {
	androidUi, moreClosed, openNews, panelShown, phoneDebugOf, termOff, uiPanel, uiPanelW, useAndroidUi, TABBAR_IDS, TABBAR_OF_PANEL, type BottomTab, type TabBarItem,
} from "../../android-ui.ts";
import { transfersRunning } from "../../android-transfers.ts";
import { showTab, toggleTerm } from "../../commands.ts";
import { isField, isToggle } from "../../focus.ts";
import { SITE } from "../../wasmdroid.ts";
import { newsSign } from "../../wasmdroid-news.ts";
import {
	BOTTOM_TABS, CLOSE_LABEL, MORE_LABEL, NEWS_LABEL, RAIL_NAMES, RESIZE_SIDE_LABEL, SIDE_LABEL, SOURCE_LABEL, THIS_PHONE, WHATS_NEW, crashTabLabel, transfersTabLabel,
} from "../../wasmdroid-text.ts";
import { ChevronIcon, CodeIcon, GlobeIcon, InfoIcon, PromptIcon, SparkIcon } from "../icons.tsx";
import { AgentPanel } from "./AgentPanel.tsx";
import { DebugPanel } from "./DebugPanel.tsx";
import { FilesPanel, FilesTools } from "./FilesPanel.tsx";
import { LegalFoot } from "./LegalFoot.tsx";
import { NetPanel } from "./NetPanel.tsx";
import { PhonesPanel } from "./PhonesPanel.tsx";
import type { RailPanel } from "./Rail.tsx";
import { SettingsPanel } from "./SettingsPanel.tsx";
import { focusOpener, SheetGrab, useSheetDrag } from "./Sheet.tsx";
import { openedBy } from "./sheet-focus.ts";
import { Splitter } from "./Splitter.tsx";
import { TabCount } from "./TabCount.tsx";

/** Closes the open panel, then focuses what opens it: rail button `back`, or tab bar item `item` (flushSync: the panel is inert first). */
function closePanel(back: string, item: TabBarItem) {
	flushSync(() => uiPanel(null));
	focusOpener(back, item);
}
/** A drag down on the sheet's grab closes the open panel (the phone layout's, so its tab bar item takes the focus). */
function dragClosed() {
	const p = panelShown(androidUi.get());
	if (!p) return;
	flushSync(() => uiPanel(null));
	document.getElementById(TABBAR_IDS[TABBAR_OF_PANEL[p]])?.focus({ preventScroll: true });
}
/** Shows a part in a sheet of its own, the focus on its Close (`close`: a selector), as the sheet it was pressed in goes. */
function openSheet(open: () => void, close: string) {
	flushSync(open);
	document.querySelector<HTMLElement>(close)?.focus({ preventScroll: true });
}

/** A select: closed, Esc means nothing to it (open, its list takes Esc and the page never sees it). */
const isSelect = (t: EventTarget | null) => typeof (t as Element | null)?.closest === "function" && !!(t as Element).closest("select");
/** Esc closes the open panel, but not from a text field (a search field clears, a name edit cancels) or once a part took it; a radio's, checkbox's or select's does. */
export const escCloses = (e: { key: string; defaultPrevented: boolean; target: EventTarget | null }) =>
	e.key === "Escape" && !e.defaultPrevented && (!isField(e.target) || isToggle(e.target) || isSelect(e.target));

/**
 * The bottom tabs a panel's head opens in the phone layout, each as its own sheet (the wide page has the tab row); in
 * the bottom sheet's head (BottomPanel.tsx) its item's tabs, `current` pressed, a press showing that tab in its place.
 */
export function SheetTabs({ tabs, current }: { tabs: readonly BottomTab[]; current?: BottomTab }) {
	const stack = useAndroidUi((s) => s.layout === "stack");
	const unseen = useAndroidUi((s) => phoneDebugOf(s).unseen), running = useAndroidUi((s) => transfersRunning(s.transfers));
	const count: Partial<Record<BottomTab, [number, string]>> = { crashes: [unseen, crashTabLabel(unseen)], transfers: [running, transfersTabLabel(running)] };
	return (
		<span className="b-sheet-tabs" hidden={!stack}>
			{tabs.map((t) => (
				<button key={t} type="button" className="b-btn small b-sheet-tab" data-tab={t} aria-label={count[t]?.[1]} aria-pressed={current && t === current}
					onClick={current ? () => showTab(t) : () => openSheet(() => showTab(t), "#android-bottom .b-sheet-close")}>
					{BOTTOM_TABS[t]}<TabCount t={t} n={count[t]?.[0] ?? 0} />
				</button>
			))}
		</span>
	);
}

/** The bottom tabs each panel's head opens in the phone layout. */
const SHEET_TABS: Partial<Record<RailPanel, readonly BottomTab[]>> = { files: ["transfers"], debug: ["logcat", "crashes"], ai: ["steps"] };

/** A panel: `id` its region, `back` its rail button; `close` the class its Close keeps for a script that finds it; `tools` in its head before Close. */
function Panel({ id, back, p, name, close: closeClass = "", tools, children }: { id: string; back: string; p: RailPanel; name: string; close?: string; tools?: ReactNode; children: ReactNode }) {
	const on = useAndroidUi((s) => panelShown(s) === p);
	const tabs = SHEET_TABS[p];
	const close = () => closePanel(back, TABBAR_OF_PANEL[p]);
	const drag = useSheetDrag(close);
	const keys = (e: KeyboardEvent) => {
		if (!escCloses(e)) return;
		e.preventDefault();
		close();
	};
	return (
		<section id={id} className="b-panel" role="region" aria-label={name} data-on={on || undefined} inert={!on} onKeyDown={keys}>
			<div className="b-panel-head" {...drag}>
				<h2>{name}</h2>
				{tabs && <SheetTabs tabs={tabs} />}
				{tools}
				<button type="button" className={`b-btn small b-panel-close ${closeClass}`} onClick={close}>{CLOSE_LABEL}</button>
			</div>
			<div className="b-panel-body">{children}</div>
		</section>
	);
}

/** More's own rows over Settings' (the phone layout's: on a wide page the rail and the top bar have them). While there
 *  is news, What's new carries the newest version as a tag and its name says so, as the top bar's sign does. */
function MoreRows({ stack }: { stack: boolean }) {
	const termIsOff = useAndroidUi(termOff);
	const sign = newsSign(useAndroidUi((s) => s.news), WHATS_NEW[0]!);
	return (
		<nav className="b-more" aria-label={MORE_LABEL} hidden={!stack}>
			<button type="button" className="b-more-row" onClick={() => openSheet(() => uiPanel("net"), "#net-panel .b-panel-close")}>
				<GlobeIcon size={16} /><span>{RAIL_NAMES.net}</span><ChevronIcon size={11} /></button>
			<button type="button" className="b-more-row" disabled={termIsOff} onClick={toggleTerm}>
				<PromptIcon size={16} /><span>{BOTTOM_TABS.terminal}</span><ChevronIcon size={11} /></button>
			<button type="button" className="b-more-row" onClick={(e) => { openedBy(e.currentTarget); androidUi.set((s) => ({ ...moreClosed(s), sheet: "about" })); }}>
				<InfoIcon size={16} /><span>About</span><ChevronIcon size={11} /></button>
			<button type="button" className="b-more-row" aria-label={sign?.label} onClick={(e) => { openedBy(e.currentTarget); openNews(moreClosed); }}>
				<SparkIcon size={16} /><span>{NEWS_LABEL}</span>{sign && <b className="b-more-new" aria-hidden="true">{sign.tag}</b>}<ChevronIcon size={11} /></button>
			<a href={SITE.source[0].href} target="_blank" rel="noopener" className="b-more-row"><CodeIcon size={16} /><span>{SOURCE_LABEL}</span><ChevronIcon size={11} /></a>
		</nav>
	);
}

export function SidePanel() {
	const running = useAndroidUi((s) => s.phase === "phone");
	const stack = useAndroidUi((s) => s.layout === "stack");
	const range = useAndroidUi((s) => s.bench.ranges.side);
	return (
		<aside id="android-side" className="b-side b-sheet" aria-label={SIDE_LABEL}>
			<SheetGrab onClose={dragClosed} />
			<Panel id="phones-panel" back="rail-phones" p="phones" name={running ? THIS_PHONE : RAIL_NAMES.phones} close="ph-close"><PhonesPanel /></Panel>
			<Panel id="files-panel" back="row-files" p="files" name={RAIL_NAMES.files} tools={<FilesTools />}><FilesPanel /></Panel>
			<Panel id="debug-panel" back="row-debug" p="debug" name={RAIL_NAMES.debug} close="dbg-close"><DebugPanel /></Panel>
			{/* agent-badge.ts panelFocus finds the AI panel's Close by .ai-close. */}
			<Panel id="ai-panel" back="row-ai" p="ai" name={RAIL_NAMES.ai} close="dbg-close ai-close"><AgentPanel /></Panel>
			<Panel id="net-panel" back="rail-net" p="net" name={RAIL_NAMES.net}><NetPanel /></Panel>
			<Panel id="android-settings" back="settings" p="settings" name={stack ? MORE_LABEL : RAIL_NAMES.settings}>
				<MoreRows stack={stack} /><SettingsPanel /><LegalFoot />
			</Panel>
			<Splitter axis="x" value={range.now} min={PANEL_W_MIN} max={range.max} label={RESIZE_SIDE_LABEL} onChange={uiPanelW} onReset={() => uiPanelW(null)} />
		</aside>
	);
}
