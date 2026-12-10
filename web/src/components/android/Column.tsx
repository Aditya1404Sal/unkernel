// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The column beside the stage (#android-column; under it in the stacked layout): in the landing phase the welcome card of
// a saved phone, the update or gone card of one of another build, or the card of one this page cannot read
// (SaveCards.tsx WelcomeCard, UpdateCard, UnreadableCard) above the
// landing's words (.android-col-landing, Landing.tsx), once the
// phone runs the panel (.android-col-panel: the Control Center,
// ControlPanel.tsx; on a stacked page the slim row and its sheet; on a wide page the Get files panel over it, FilesPanel.tsx). android.css shows one group per phase (#android's
// data-phase) and lays the column out per #android's data-layout; the notices sit over it (Page.tsx Notes).
import { useAndroidUi } from "../../android-ui.ts";
import { ControlPanel } from "./ControlPanel.tsx";
import { Landing } from "./Landing.tsx";
import { FilesPanel } from "./FilesPanel.tsx";
import { ReceiveCard } from "./ShareCards.tsx";
import { UnreadableCard, UpdateCard, WelcomeCard } from "./SaveCards.tsx";

export function Column() {
	// The Get files panel covers the panel: nothing behind it takes a key or a click.
	const covered = useAndroidUi((s) => s.filesOpen && s.layout === "wide");
	return (
		<aside id="android-column" aria-label="wasmdroid">
			<div className="android-col-landing"><ReceiveCard /><WelcomeCard /><UpdateCard /><UnreadableCard /><Landing /></div>
			<div className="android-col-panel" inert={covered}><ControlPanel /></div>
			<FilesPanel />
		</aside>
	);
}
