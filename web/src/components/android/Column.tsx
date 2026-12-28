// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The column beside the stage (#android-column; under it in the stacked layout): in the landing phase the welcome card of
// a saved phone, the update or gone card of one of another build, or the card of one this page cannot read
// (SaveCards.tsx WelcomeCard, UpdateCard, UnreadableCard) above the
// landing's words (.android-col-landing, Landing.tsx), once the
// phone runs the panel (.android-col-panel: the Control Center,
// ControlPanel.tsx; on a stacked page the slim row and its sheet), and on a wide page the overlays after it: the
// Get files panel (FilesPanel.tsx) and the terminal's panel (TermPanel.tsx). android.css shows one group per phase
// (#android's data-phase) and lays the column out per #android's data-layout; the notices sit over it (Page.tsx Notes).
// The legal footer (LegalFoot.tsx) closes the column in both phases (on a stacked page while the phone runs, below the
// first view: android.css).
// The column's overlays (wide): the Get files panel and the terminal's panel (absolute, inset 0, opaque) cover the Control
// Center and the footer, which are inert while one shows; Files and the terminal are apart (bench), the terminal's on top.
import { filesShown, termShown, useAndroidUi } from "../../android-ui.ts";
import { ControlPanel } from "./ControlPanel.tsx";
import { Landing } from "./Landing.tsx";
import { LegalFoot } from "./LegalFoot.tsx";
import { FilesPanel } from "./FilesPanel.tsx";
import { ReceiveCard } from "./ShareCards.tsx";
import { UnreadableCard, UpdateCard, WelcomeCard } from "./SaveCards.tsx";
import { TermPanel } from "./TermPanel.tsx";

export function Column() {
	// The Get files panel and the terminal's panel cover the Control Center and the footer: nothing behind them takes a key
	// or a click.
	const covered = useAndroidUi((s) => s.layout === "wide" && (filesShown(s) || (s.phase === "phone" && termShown(s))));
	return (
		<aside id="android-column" aria-label="wasmdroid">
			<div className="android-col-landing"><ReceiveCard /><WelcomeCard /><UpdateCard /><UnreadableCard /><Landing /></div>
			<div className="android-col-panel" inert={covered}><ControlPanel /></div>
			<LegalFoot inert={covered} />
			<FilesPanel />
			<TermPanel />
		</aside>
	);
}
