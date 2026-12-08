// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The column beside the stage (#android-column; under it in the stacked layout): in the landing phase the landing's
// words (.android-col-landing, Landing.tsx), once the phone runs the panel's slot (.android-col-panel). android.css shows one
// group per phase (#android's data-phase) and lays the column out per #android's data-layout; the notices sit over it
// (Page.tsx Notes).
import { Landing } from "./Landing.tsx";

export function Column() {
	return (
		<aside id="android-column" aria-label="wasmdroid">
			<div className="android-col-landing"><Landing /></div>
			<div className="android-col-panel" />
		</aside>
	);
}
