// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The bottom panel (bench.css .b-bottom): Logcat, Crashes, Terminal, AI steps and Transfers, tabs the arrows move
// along, over one pane each, all mounted; the terminal's pane keeps its size and only hides. Transfers lists this tab's
// transfers and installs, its tab counting the running ones. Wide and open, the handle on its top edge (Splitter.tsx,
// before it: the panel clips its own box) sizes it. In the phone layout the open tab is a sheet (Sheet.tsx) with its
// grab and a head of its own, opened from a panel's head (SidePanel.tsx) or More; the terminal's is TermSheet.
import type { KeyboardEvent } from "react";
import { flushSync } from "react-dom";
import { rovingStep } from "../../android-focus.ts";
import { BOTTOM_MIN_H } from "../../android-layout.ts";
import { transferLine, transferPct, transfersRunning } from "../../android-transfers.ts";
import {
	agentOf, agentOff, androidUi, bottomShown, debugOff, filesApi, phoneDebugOf, termOff, uiBottom, uiBottomH, uiBottomToggle, useAndroidUi, TAB_IDS, TABBAR_OF_TAB,
	type BottomTab,
} from "../../android-ui.ts";
import { showTab, toggleTerm } from "../../commands.ts";
import {
	AI_NO_STEPS, BOTTOM_TABS, BOTTOM_TABS_LABEL, CANCEL_LABEL, CLOSE_LABEL, LINK_ROWS, RESIZE_BOTTOM_LABEL, TERM_LABEL, TERM_TIP, TRANSFER_DIR, TRANSFERS_NONE, crashTabLabel,
	transfersTabLabel,
} from "../../wasmdroid-text.ts";
import { DownloadIcon, UploadIcon } from "../icons.tsx";
import { CrashesPane } from "./CrashesPane.tsx";
import { FillLine } from "./FillLine.tsx";
import { LogPane } from "./LogPane.tsx";
import { focusOpener, SheetGrab, useSheetDrag } from "./Sheet.tsx";
import { escCloses, SheetTabs } from "./SidePanel.tsx";
import { Splitter } from "./Splitter.tsx";
import { TabCount } from "./TabCount.tsx";
import { TermPanel } from "./TermPanel.tsx";
import { TermSheet } from "./TermSheet.tsx";

const TAB_ORDER: readonly BottomTab[] = ["logcat", "crashes", "terminal", "steps", "transfers"];

/**
 * A tab: `id` its button, `controls` its pane; a press on the shown tab closes the panel; `rover`: the one Tab reaches;
 * `count` beside its name (TabCount.tsx).
 */
function Tab({ id, t, controls, off, rover, label, help, count }: {
	id: string; t: BottomTab; controls: string; off: boolean; rover: boolean; label?: string; help?: string; count?: number;
}) {
	const on = useAndroidUi((s) => bottomShown(s, t));
	return (
		<button id={id} type="button" className="b-tab" aria-label={label} data-help={help} aria-expanded={on} aria-controls={controls} data-on={on || undefined}
			disabled={off} tabIndex={rover ? 0 : -1} data-tab={t} onClick={t === "terminal" ? toggleTerm : () => uiBottomToggle(t)}>
			{BOTTOM_TABS[t]}<TabCount t={t} n={count ?? 0} />
		</button>
	);
}

const two = (n: number) => String(n).padStart(2, "0");
/** A step's time of day, to the second. */
const clockOf = (at: number) => {
	const d = new Date(at);
	return `${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}`;
};

/** The AI's steps, newest first: the newest marked new when the AI made it (its step, or asking to connect). */
function Steps() {
	const steps = useAndroidUi((s) => agentOf(s).steps);
	if (steps.length === 0) return <p className="b-mono b-empty">{AI_NO_STEPS}</p>;
	return (
		<ol className="b-steps" reversed>
			{steps.map((s, i) => <li key={s.id} data-by={s.by} data-new={(i === 0 && (s.by === "ai" || s.text === LINK_ROWS.asked)) || undefined}><time>{clockOf(s.at)}</time><span>{s.text}</span></li>)}
		</ol>
	);
}

/** The transfers, newest first: the direction, the name, the fill line and what is done; a running zip's Cancel. */
function Transfers() {
	const rows = useAndroidUi((s) => s.transfers);
	if (rows.length === 0) return <p className="b-mono b-empty">{TRANSFERS_NONE}</p>;
	return (
		<ol className="b-xfers">
			{rows.map((t) => (
				<li key={t.id} className="b-xfer" data-state={t.state} data-cut={t.of !== undefined || undefined}>
					<span className="b-xfer-dir" role="img" aria-label={TRANSFER_DIR[t.dir]} title={TRANSFER_DIR[t.dir]}>
						{t.dir === "in" ? <UploadIcon size={14} stroke={1.8} /> : <DownloadIcon size={14} stroke={1.8} />}
					</span>
					<span className="b-xfer-name" title={t.name}>{t.name}</span>
					<FillLine pct={transferPct(t)} />
					<span className="b-xfer-line b-mono">{transferLine(t)}</span>
					{t.unit === "files" && t.state === "running" && <button type="button" className="b-btn small b-xfer-cancel" onClick={() => filesApi()?.cancel()}>{CANCEL_LABEL}</button>}
				</li>
			))}
		</ol>
	);
}

export function BottomPanel() {
	// The crashes not seen in the Crashes tab yet: the rail's Debug shows the same count.
	const unseen = useAndroidUi((s) => phoneDebugOf(s).unseen);
	const debugIsOff = useAndroidUi(debugOff), termIsOff = useAndroidUi(termOff), agentIsOff = useAndroidUi(agentOff);
	const logcat = useAndroidUi((s) => bottomShown(s, "logcat")), crashTab = useAndroidUi((s) => bottomShown(s, "crashes"));
	const term = useAndroidUi((s) => bottomShown(s, "terminal")), steps = useAndroidUi((s) => bottomShown(s, "steps"));
	const transfers = useAndroidUi((s) => bottomShown(s, "transfers")), running = useAndroidUi((s) => transfersRunning(s.transfers));
	const current = useAndroidUi((s) => s.bench.bottom);
	const open = useAndroidUi((s) => s.bench.bottomOpen), range = useAndroidUi((s) => s.bench.ranges.bottom);
	// The phone layout's sheet of the open tab (the terminal's is its own, TermSheet.tsx).
	const sheet = useAndroidUi((s) => s.layout === "stack" && s.bench.bottomOpen && s.bench.bottom !== "terminal");
	// One tab in the Tab order (the shown one, else the first that is on); the arrows, Home and End move along those on,
	// and show the reached tab while the panel is open.
	const offOf: Record<BottomTab, boolean> = { logcat: debugIsOff, crashes: debugIsOff, terminal: termIsOff, steps: agentIsOff, transfers: false };
	const on = TAB_ORDER.filter((t) => !offOf[t]);
	const rover = offOf[current] ? on[0] : current;
	const keys = (e: KeyboardEvent) => {
		const at = on.findIndex((t) => document.getElementById(TAB_IDS[t]) === document.activeElement);
		const to = rovingStep(at, on.length, e.key);
		if (to === null) return;
		e.preventDefault();
		const t = on[to]!;
		document.getElementById(TAB_IDS[t])?.focus();
		if (androidUi.get().bench.bottomOpen) showTab(t);
	};
	const closeSheet = () => {
		flushSync(() => uiBottom(current, false));
		focusOpener(TAB_IDS[current], TABBAR_OF_TAB[current]);
	};
	const keysOfSheet = (e: KeyboardEvent) => {
		if (!sheet || !escCloses(e)) return;
		e.preventDefault();
		closeSheet();
	};
	const drag = useSheetDrag(closeSheet);
	// The sheet's head switches between the tabs its tab bar item opens (Debug: Logcat and Crashes).
	const siblings = TAB_ORDER.filter((t) => t !== "terminal" && TABBAR_OF_TAB[t] === TABBAR_OF_TAB[current]);
	return (
		<>
			<Splitter axis="y" value={range.now} min={BOTTOM_MIN_H} max={range.max} label={RESIZE_BOTTOM_LABEL} hidden={!open} onChange={uiBottomH} onReset={() => uiBottomH(null)} />
			<section id="android-bottom" className="b-bottom b-sheet" aria-label="Bottom panel" data-sheet={sheet || undefined} onKeyDown={keysOfSheet}>
				<div className="b-sheet-top" hidden={!sheet}>
					<SheetGrab onClose={closeSheet} />
					<div className="b-panel-head b-sheet-head" {...drag}>
						<h2>{BOTTOM_TABS[current]}</h2>
						{siblings.length > 1 && <SheetTabs tabs={siblings} current={current} />}
						<button type="button" className="b-btn small b-panel-close b-sheet-close" onClick={closeSheet}>{CLOSE_LABEL}</button>
					</div>
				</div>
				<div className="b-tabs" role="toolbar" aria-label={BOTTOM_TABS_LABEL} onKeyDown={keys}>
					<Tab id="tab-logcat" t="logcat" controls="pane-logcat" off={debugIsOff} rover={rover === "logcat"} />
					<Tab id="tab-crashes" t="crashes" controls="pane-crashes" off={debugIsOff} rover={rover === "crashes"} label={crashTabLabel(unseen)} count={unseen} />
					<Tab id="row-term" t="terminal" controls="pane-terminal" off={termIsOff} rover={rover === "terminal"} label={TERM_LABEL} help={TERM_TIP} />
					<Tab id="tab-steps" t="steps" controls="pane-steps" off={agentIsOff} rover={rover === "steps"} />
					<Tab id="tab-transfers" t="transfers" controls="pane-transfers" off={false} rover={rover === "transfers"} label={transfersTabLabel(running)} count={running} />
				</div>
				<div id="pane-logcat" className="b-pane" data-pane="logcat" role="region" aria-label={BOTTOM_TABS.logcat} hidden={!logcat}>{logcat && <LogPane />}</div>
				<div id="pane-crashes" className="b-pane" data-pane="crashes" role="region" aria-label={BOTTOM_TABS.crashes} hidden={!crashTab}><CrashesPane /></div>
				<div id="pane-terminal" className="b-pane" role="region" aria-label={BOTTOM_TABS.terminal} data-pane="terminal" data-on={term || undefined}><TermPanel /><TermSheet /></div>
				<div id="pane-steps" className="b-pane" role="region" aria-label={BOTTOM_TABS.steps} hidden={!steps}><Steps /></div>
				<div id="pane-transfers" className="b-pane" data-pane="transfers" role="region" aria-label={BOTTOM_TABS.transfers} hidden={!transfers}><Transfers /></div>
			</section>
		</>
	);
}
