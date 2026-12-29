// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The bottom panel (bench.css .b-bottom): the tab row and the five panes, one shown while the panel is open (#android's
// data-bottom). Logcat (#tab-logcat: the live log, LogPane.tsx) and Crashes (#tab-crashes, its count; CrashesPane.tsx)
// while Debug is not off; Terminal (#row-term: the root terminal, TermPanel.tsx on a wide page, the line console's sheet,
// TermSheet.tsx, in the phone layout; a shell of the layout's shape starts when none ran yet; off while termOff); AI
// steps (#tab-steps, AgentPanel.tsx Steps) while an AI can use the phone; Transfers (#tab-transfers). A press on the
// shown tab closes the panel. The Terminal pane is never hidden: the terminal keeps its size and its grid (TermPanel).
import { flushSync } from "react-dom";
import {
	agentOff, androidUi, bottomShown, debugOff, hideTerm, phoneDebugOf, showTerm, termApi, termOff, termShapeFor, termShown, termStartNeeded, uiBottomToggle, useAndroidUi,
	type BottomTab,
} from "../../android-ui.ts";
import { BOTTOM_TABS, TERM_LABEL, TERM_TIP, TRANSFERS_NONE } from "../../wasmdroid-text.ts";
import { Steps } from "./AgentPanel.tsx";
import { CrashesPane } from "./CrashesPane.tsx";
import { LogPane } from "./LogPane.tsx";
import { TermPanel } from "./TermPanel.tsx";
import { TermSheet } from "./TermSheet.tsx";

/**
 * Terminal: hides it when it shows. Else it shows, and a shell of the layout's shape starts when none ran yet
 * (termStartNeeded); after an end it shows that end's line and New shell. Both in one flushSync, so the sheet's input
 * takes the focus in the tap (a phone raises its keyboard).
 */
function toggleTerm() {
	const s = androidUi.get(), { term, layout } = s;
	if (termShown(s)) return hideTerm();
	flushSync(() => {
		showTerm();
		if (termStartNeeded(term, layout)) void termApi()?.open(termShapeFor(layout));
	});
}

/** A tab: `id` its button, `controls` its pane; a press on the shown tab closes the panel. */
function Tab({ id, t, controls, off, label, help, count }: { id: string; t: BottomTab; controls: string; off: boolean; label?: string; help?: string; count?: number }) {
	const on = useAndroidUi((s) => bottomShown(s, t));
	return (
		<button id={id} type="button" className="b-tab" aria-label={label} data-help={help} aria-expanded={on} aria-controls={controls} data-on={on || undefined}
			disabled={off} onClick={t === "terminal" ? toggleTerm : () => uiBottomToggle(t)}>
			{BOTTOM_TABS[t]}{!!count && <span className="b-tab-n" aria-hidden="true">{count}</span>}
		</button>
	);
}

export function BottomPanel() {
	const crashes = useAndroidUi((s) => phoneDebugOf(s).crashes.length);
	const debugIsOff = useAndroidUi(debugOff), termIsOff = useAndroidUi(termOff), agentIsOff = useAndroidUi(agentOff);
	const logcat = useAndroidUi((s) => bottomShown(s, "logcat")), crashTab = useAndroidUi((s) => bottomShown(s, "crashes"));
	const term = useAndroidUi((s) => bottomShown(s, "terminal")), steps = useAndroidUi((s) => bottomShown(s, "steps"));
	const transfers = useAndroidUi((s) => bottomShown(s, "transfers"));
	return (
		<section id="android-bottom" className="b-bottom" aria-label="Bottom panel">
			<div className="b-tabs">
				<Tab id="tab-logcat" t="logcat" controls="pane-logcat" off={debugIsOff} />
				<Tab id="tab-crashes" t="crashes" controls="pane-crashes" off={debugIsOff} count={crashes} />
				<Tab id="row-term" t="terminal" controls="pane-terminal" off={termIsOff} label={TERM_LABEL} help={TERM_TIP} />
				<Tab id="tab-steps" t="steps" controls="pane-steps" off={agentIsOff} />
				<Tab id="tab-transfers" t="transfers" controls="pane-transfers" off={false} />
			</div>
			<div id="pane-logcat" className="b-pane" data-pane="logcat" role="region" aria-label={BOTTOM_TABS.logcat} hidden={!logcat}>{logcat && <LogPane />}</div>
			<div id="pane-crashes" className="b-pane" role="region" aria-label={BOTTOM_TABS.crashes} hidden={!crashTab}><CrashesPane /></div>
			<div id="pane-terminal" className="b-pane" role="region" aria-label={BOTTOM_TABS.terminal} data-pane="terminal" data-on={term || undefined}><TermPanel /><TermSheet /></div>
			<div id="pane-steps" className="b-pane" role="region" aria-label={BOTTOM_TABS.steps} hidden={!steps}><Steps /></div>
			<div id="pane-transfers" className="b-pane" role="region" aria-label={BOTTOM_TABS.transfers} hidden={!transfers}><p className="b-mono b-empty">{TRANSFERS_NONE}</p></div>
		</section>
	);
}
