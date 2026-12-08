// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The running phone's Control Center (.android-cc, in the column's panel slot, Column.tsx), modelled on unkernel's own
// (components/ControlCenter.tsx). One tree for both layouts, which android.css lays out by #android's data-layout:
// - wide, top to bottom in a two-column grid: the brand row (the wordmark; Source, About), the state line (a dot in the
//   state's colour, its name, the facts in mono: stateLine), the tiles Install APK, Full screen, Look and Restart
//   ("Will my app work?" under them when open), the rows Back, Home and Apps, the settings rows CPUs, Screen and Look,
//   and the links (Will my app work?, Details, Report a problem, Advanced) with Off beside them; nothing behind a menu.
// - stack: the slim row under the phone (PhoneRow.tsx: Back, Home, Apps, Install APK, ?, Look, Full screen, Off, More);
//   More opens the rest (SettingsPopover.tsx) as a popover over the row, a bottom sheet below 640 px.
// The two groups' boxes (#android-settings, #android-row) are `display: contents` on a wide page, so their buttons are
// the grid's own items. The row comes first, so on a stacked page Tab goes from More into its sheet. After the session
// ended (`ended`) the keys that need the machine dim.
import { useEffect, useReducer } from "react";
import { androidUi, useAndroidUi } from "../../android-ui.ts";
import { stateLine } from "../../android-view.ts";
import { SITE } from "../../wasmdroid.ts";
import { ApkPanel } from "./ApkPanel.tsx";
import { PhoneRow } from "./PhoneRow.tsx";
import { SettingsPopover } from "./SettingsPopover.tsx";

export function ControlPanel() {
	const ended = useAndroidUi((s) => s.ended);
	return (
		<div className="android-cc" data-ended={ended || undefined}>
			<PhoneRow />
			<SettingsPopover>
				<nav className="android-landing-nav cc-brand" aria-label="wasmdroid">
					<b className="android-brand">wasm<span>droid</span></b>
					<span className="android-landing-links">
						<a href={SITE.source[0].href} target="_blank" rel="noopener">Source</a>
						<button id="android-about" type="button" onClick={() => androidUi.set({ popover: false, sheet: "about" })}>About</button>
					</span>
				</nav>
				<StateLine />
			</SettingsPopover>
			<ApkPanel />
		</div>
	);
}

/** Renders again each second while `on`. */
function useEachSecond(on: boolean) {
	const [, tick] = useReducer((n: number) => n + 1, 0);
	useEffect(() => {
		if (!on) return;
		const t = setInterval(tick, 1000);
		return () => clearInterval(t);
	}, [on]);
}

/** The state line (stateLine); its uptime counts while the line is in view (the panel, or the open sheet). */
function StateLine() {
	const cpus = useAndroidUi((s) => s.cpus);
	const ran = useAndroidUi((s) => s.ran);
	const ended = useAndroidUi((s) => s.ended);
	const net = useAndroidUi((s) => s.net);
	const runningSince = useAndroidUi((s) => s.runningSince);
	const shown = useAndroidUi((s) => s.phase === "phone" && (s.layout === "wide" || s.popover));
	useEachSecond(shown && runningSince !== null && !ended);
	const line = stateLine({ cpus, ran, ended, net, runningSince }, performance.now());
	return (
		<p className="cc-state">
			<span className="cc-state-name"><span aria-hidden="true" className="cc-dot" data-tone={line.tone} />{line.name}</span>
			{line.facts.length > 0 && <span className="cc-facts">{line.facts.join(" · ")}</span>}
		</p>
	);
}
