// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The phone layout's tab bar (bench.css .b-tabbar, in place of the rail): Phones, Files, Debug, AI and More, each its
// name under its icon. A press opens its sheet (Sheet.tsx), one at a time, or closes it when it is the open one; More's
// is the Settings panel with Internet, the terminal, About, What's new and Source over it. An item is lit while its
// sheet shows, a bottom tab's sheet too (tabBarShown). While the AI's accept card is the sheet, AI is lit and a press
// does nothing, so the answer brings back the sheet from before. Files, Debug and AI are off until Android runs; Debug
// counts unseen crashes, AI has the rail's dot.
import type { ReactNode } from "react";
import { acceptSheet } from "../../agent-badge.ts";
import {
	agentDot, agentOf, agentOff, agentTile, androidUi, debugOff, filesOff, openMore, phoneDebugOf, tabBarShown, uiAgentPanel, uiDebugOpen, uiPanel, uiSheetClosed, useAndroidUi,
	type TabBarItem,
} from "../../android-ui.ts";
import { openFiles } from "../../commands.ts";
import { TABBAR_NAMES, agentTileLabel, debugTileLabel } from "../../wasmdroid-text.ts";
import { BotIcon, BugIcon, DotsIcon, FolderIcon, PhonesIcon } from "../icons.tsx";

const OPEN: Record<TabBarItem, () => void> = {
	phones: () => uiPanel("phones"),
	files: openFiles,
	debug: () => uiDebugOpen(true),
	ai: () => uiAgentPanel(true),
	more: openMore,
};
/** A press on item `t`: its sheet, or none when its sheet is the one that shows; nothing while the accept card asks. */
export function pressTab(t: TabBarItem): void {
	const s = androidUi.get();
	if (acceptSheet(s)) return;
	if (tabBarShown(s) === t) uiSheetClosed();
	else OPEN[t]();
}

function Item({ id, t, controls, icon, off = false, label, mark }: { id: string; t: TabBarItem; controls: string; icon: ReactNode; off?: boolean; label?: string; mark?: ReactNode }) {
	const on = useAndroidUi((s) => (acceptSheet(s) ? t === "ai" : tabBarShown(s) === t));
	return (
		<button id={id} type="button" className="b-tabbar-item" aria-label={label} aria-expanded={on} aria-controls={controls} data-on={on || undefined} disabled={off}
			onClick={() => pressTab(t)}>
			{icon}<span className="b-tabbar-name">{TABBAR_NAMES[t]}</span>{mark}
		</button>
	);
}

export function TabBar() {
	const unseen = useAndroidUi((s) => phoneDebugOf(s).unseen);
	const mark = useAndroidUi((s) => agentTile(agentOf(s)).mark);
	const dot = useAndroidUi((s) => agentDot(agentTile(agentOf(s))));
	const filesIsOff = useAndroidUi(filesOff), debugIsOff = useAndroidUi(debugOff), agentIsOff = useAndroidUi(agentOff);
	// While the accept card asks, AI is expanded with the card's sheet.
	const asks = useAndroidUi(acceptSheet);
	return (
		<nav id="android-tabbar" className="b-tabbar" aria-label="Panels">
			<Item id="tabbar-phones" t="phones" controls="phones-panel" icon={<PhonesIcon size={18} stroke={1.8} />} />
			<Item id="tabbar-files" t="files" controls="files-panel" icon={<FolderIcon size={18} stroke={1.8} />} off={filesIsOff} />
			<Item id="tabbar-debug" t="debug" controls="debug-panel" icon={<BugIcon size={18} stroke={1.8} />} off={debugIsOff} label={debugTileLabel(unseen)}
				mark={unseen > 0 && <span className="b-rail-count" aria-hidden="true">{unseen}</span>} />
			<Item id="tabbar-ai" t="ai" controls={asks ? "ai-accept-sheet" : "ai-panel"} icon={<BotIcon size={18} stroke={1.8} />} off={agentIsOff} label={agentTileLabel(mark)}
				mark={dot && <i className="b-rail-dot" data-tone={dot} aria-hidden="true" />} />
			<Item id="tabbar-more" t="more" controls="android-settings" icon={<DotsIcon size={18} stroke={1.8} />} />
		</nav>
	);
}
