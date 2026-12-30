// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The rail (bench.css .b-rail): one button per side panel, its name under its icon, a press on the open one closes it;
// Files, Debug and AI are off until Android runs. Debug counts unseen crashes; AI's dot is agentDot's.
import type { ReactNode } from "react";
import {
	agentDot, agentOf, agentOff, agentTile, androidUi, debugOff, filesOff, filesShown, panelShown, phoneDebugOf, uiAgentPanel, uiDebugOpen, uiFiles, uiPanelToggle, useAndroidUi,
	type BenchPanel,
} from "../../android-ui.ts";
import { openFiles } from "../../commands.ts";
import { DEBUG_TIP, RAIL_NAMES, agentTileLabel, debugTileLabel } from "../../wasmdroid-text.ts";
import { BotIcon, BugIcon, FolderIcon, GlobeIcon, PhonesIcon, SettingsIcon } from "../icons.tsx";

/** A rail panel: a side panel but More (the phone layout's name for Settings). */
export type RailPanel = Exclude<BenchPanel, "more">;

/** Files: opens or closes its panel; opening reads the six folders and the open one, as Refresh does (openFiles). */
const toggleFiles = () => (filesShown(androidUi.get()) ? uiFiles({ filesOpen: false }) : openFiles());
const PRESS: Record<RailPanel, () => void> = {
	phones: () => uiPanelToggle("phones"),
	files: toggleFiles,
	debug: () => uiDebugOpen(panelShown(androidUi.get()) !== "debug"),
	ai: () => uiAgentPanel(panelShown(androidUi.get()) !== "ai"),
	net: () => uiPanelToggle("net"),
	settings: () => uiPanelToggle("settings"),
};

function Item({ id, p, controls, icon, off = false, label, help, mark }: {
	id: string; p: RailPanel; controls: string; icon: ReactNode; off?: boolean; label?: string; help?: string; mark?: ReactNode;
}) {
	const on = useAndroidUi((s) => panelShown(s) === p);
	return (
		<button id={id} type="button" className="b-rail-item" aria-label={label} data-help={help} aria-expanded={on} aria-controls={controls} data-on={on || undefined}
			disabled={off} onClick={PRESS[p]}>
			{icon}<span className="b-rail-name">{RAIL_NAMES[p]}</span>{mark}
		</button>
	);
}

export function Rail() {
	const unseen = useAndroidUi((s) => phoneDebugOf(s).unseen);
	const mark = useAndroidUi((s) => agentTile(agentOf(s)).mark);
	const dot = useAndroidUi((s) => agentDot(agentTile(agentOf(s))));
	const filesIsOff = useAndroidUi(filesOff), debugIsOff = useAndroidUi(debugOff), agentIsOff = useAndroidUi(agentOff);
	return (
		<nav id="android-rail" className="b-rail" aria-label="Panels">
			<Item id="rail-phones" p="phones" controls="phones-panel" icon={<PhonesIcon size={18} stroke={1.8} />} />
			<Item id="row-files" p="files" controls="files-panel" icon={<FolderIcon size={18} stroke={1.8} />} off={filesIsOff} />
			<Item id="row-debug" p="debug" controls="debug-panel" icon={<BugIcon size={18} stroke={1.8} />} off={debugIsOff} label={debugTileLabel(unseen)} help={DEBUG_TIP}
				mark={unseen > 0 && <span className="b-rail-count" aria-hidden="true">{unseen}</span>} />
			<Item id="row-ai" p="ai" controls="ai-panel" icon={<BotIcon size={18} stroke={1.8} />} off={agentIsOff} label={agentTileLabel(mark)}
				mark={dot && <i className="b-rail-dot" data-tone={dot} aria-hidden="true" />} />
			<Item id="rail-net" p="net" controls="net-panel" icon={<GlobeIcon size={18} stroke={1.8} />} />
			<span className="b-rail-rule" aria-hidden="true" />
			<Item id="settings" p="settings" controls="android-settings" icon={<SettingsIcon size={18} stroke={1.8} />} />
		</nav>
	);
}
