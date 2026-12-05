// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The start card (wasmdroid.dev): in the phone's place, before anything downloads, it says what the page needs and
// asks for Start (android-ui.ts uiStartCard; android.ts main() waits for it).
import { startPressed } from "../../android-ui.ts";
import { AlertButton, AlertContent } from "../Dialog.tsx";

export function StartCard() {
	return (
		<section id="start-card" aria-labelledby="start-card-title" className="alert alert-wide">
			<AlertContent id="start-card" icon="mark" title="Android in your browser"
				msg="LineageOS 24 (Android 17) on a real Linux kernel compiled to WebAssembly, running in this tab."
				actions={<AlertButton kind="primary" id="start-button" onClick={startPressed} autoFocus>Start</AlertButton>}>
				<ul className="android-sheet-body">
					<li>Needs desktop Chrome or Edge, and about 16 GB of RAM.</li>
					<li>Downloads about 320 MB when you press Start.</li>
					<li>Tested on macOS with Chrome. Other systems may work.</li>
					<li>This version has no internet.</li>
				</ul>
			</AlertContent>
		</section>
	);
}
