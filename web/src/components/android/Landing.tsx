// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The landing's words (wasmdroid-text.ts) around the phone, "center stage": above it the site's name with its links, the
// headline and the lead (Landing); under it the screen size switch, the line of how it works, and the footer
// (LandingFoot). Once the phone starts (phase "phone") they fade away and take no room.
import { androidUi, useAndroidUi } from "../../android-ui.ts";
import { SITE } from "../../wasmdroid.ts";
import { FOOT, HEADLINE, HOW, LAST_STOPPED, LEAD, REQS } from "../../wasmdroid-text.ts";
import { ReportLinks } from "./ReportLinks.tsx";
import { ResSwitch } from "./ResSwitch.tsx";

export function Landing() {
	return (
		<header className="android-landing android-landing-top">
			<nav className="android-landing-nav" aria-label="wasmdroid">
				<b className="android-brand">wasm<span>droid</span></b>
				<span className="android-landing-links">
					<a href="#how">How it works</a>
					<a href={SITE.source[0].href}>Source</a>
					<button type="button" onClick={() => androidUi.set({ sheet: "about" })}>About</button>
				</span>
			</nav>
			<h1 className="android-headline">{HEADLINE}</h1>
			<p className="android-lead">{LEAD}</p>
		</header>
	);
}

export function LandingFoot() {
	const phase = useAndroidUi((s) => s.phase);
	const lastStopped = useAndroidUi((s) => s.lastStopped);
	return (
		<footer className="android-landing android-landing-bottom">
			{phase === "landing" && <ResSwitch />}
			{phase === "landing" && lastStopped && <p className="android-last-stopped">{LAST_STOPPED} <ReportLinks links={lastStopped} /></p>}
			<p id="how" className="android-how">
				{HOW.map((step, i) => <span key={step}>{i > 0 && <i aria-hidden="true">→ </i>}{step}</span>)}
			</p>
			<p className="android-foot"><span>{REQS}</span><span>{FOOT}</span></p>
		</footer>
	);
}
