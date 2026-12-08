// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The landing's words (wasmdroid-text.ts) in the column (Column.tsx), left-aligned, top to bottom: the brand row (the
// wordmark; How it works, Source, About), the headline and the lead; a hairline; the rows of what Start runs (Screen:
// the size switch, ResSwitch.tsx; Android: its version; Download: what Start fetches, or that it is kept); the line of how it works (#how, which "How it works" scrolls to); a hairline; the
// requirements and the credits. Shown only in the landing phase (android.css).
import { androidUi, useAndroidUi } from "../../android-ui.ts";
import { SITE } from "../../wasmdroid.ts";
import { ANDROID_VERSION, FOOT, HEADLINE, HOW, LEAD, REQS } from "../../wasmdroid-text.ts";
import { downloadRow } from "../../wasmdroid-visit.ts";
import { ResSwitch } from "./ResSwitch.tsx";

export function Landing() {
	const phase = useAndroidUi((s) => s.phase);
	const has1440 = useAndroidUi((s) => s.has1440);
	const download = useAndroidUi((s) => downloadRow(s.downloadTotal, s.kept !== null));
	return (
		<>
			<header className="android-landing-head">
				<nav className="android-landing-nav" aria-label="wasmdroid">
					<b className="android-brand">wasm<span>droid</span></b>
					<span className="android-landing-links">
						<a href="#how">How it works</a>
						<a href={SITE.source[0].href} target="_blank" rel="noopener">Source</a>
						<button type="button" onClick={() => androidUi.set({ sheet: "about" })}>About</button>
					</span>
				</nav>
				<h1 className="android-headline">{HEADLINE}</h1>
				<p className="android-lead">{LEAD}</p>
			</header>
			<hr className="android-col-rule" />
			{/* The running phone's switch is in Settings: one switch mounted at a time, so its ids stay unique. */}
			<div className="android-col-rows">
				{phase === "landing" && has1440 && <div className="cc-set"><span className="cc-label">Screen</span><ResSwitch /></div>}
				<div className="cc-set"><span className="cc-label">Android</span><span className="android-row-value">{ANDROID_VERSION}</span></div>
				{download && <div className="cc-set"><span className="cc-label">Download</span><span className="android-row-value">{download}</span></div>}
			</div>
			<p id="how" className="android-how">
				{HOW.map((step, i) => <span key={step}>{i > 0 && <i aria-hidden="true">→ </i>}{step}</span>)}
			</p>
			<hr className="android-col-rule" />
			<footer className="android-foot"><span>{REQS}</span><span>{FOOT}</span></footer>
		</>
	);
}
