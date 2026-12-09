// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The column beside the stage (#android-column; under it in the stacked layout): in the landing phase the welcome card of
// a saved phone, or the update or gone card of one of another build (SaveCards.tsx WelcomeCard, UpdateCard) above the
// landing's words (.android-col-landing, Landing.tsx), once the
// phone runs the panel (.android-col-panel: the Control Center,
// ControlPanel.tsx; on a stacked page the slim row and its sheet). android.css shows one group per phase (#android's
// data-phase) and lays the column out per #android's data-layout; the notices sit over it (Page.tsx Notes).
import { ControlPanel } from "./ControlPanel.tsx";
import { Landing } from "./Landing.tsx";
import { UpdateCard, WelcomeCard } from "./SaveCards.tsx";

export function Column() {
	return (
		<aside id="android-column" aria-label="wasmdroid">
			<div className="android-col-landing"><WelcomeCard /><UpdateCard /><Landing /></div>
			<div className="android-col-panel"><ControlPanel /></div>
		</aside>
	);
}
