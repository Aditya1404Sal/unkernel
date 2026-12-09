// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The column's brand row (Landing.tsx before Start, ControlPanel.tsx once the phone runs): the wordmark, "wasm" and a
// green "droid", and its links: How it works (`how`, before Start: to #how), Source (in a new tab, so a running phone
// stays) and About (its sheet; `aboutId` on the panel's).
import { androidUi } from "../../android-ui.ts";
import MASCOT_URL from "../../assets/wasmdroid-mascot.svg?url";
import { SITE } from "../../wasmdroid.ts";

export function BrandRow({ how, aboutId, className = "" }: { how?: boolean; aboutId?: string; className?: string }) {
	return (
		<nav className={`android-landing-nav ${className}`} aria-label="Site links">
			<span className="android-brand-row">
				<img src={MASCOT_URL} width={56} height={56} alt="" />
				<b className="android-brand">wasm<span>droid</span></b>
			</span>
			<span className="android-landing-links">
				{how && <a href="#how">How it works</a>}
				<a href={SITE.source[0].href} target="_blank" rel="noopener">Source</a>
				<button id={aboutId} type="button" onClick={() => androidUi.set({ popover: false, sheet: "about" })}>About</button>
			</span>
		</nav>
	);
}
