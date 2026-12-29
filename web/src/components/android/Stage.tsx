// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The stage (bench.css .b-stage): the dot grid with the phone (#left, Phone.tsx) as large as the room allows, under it the
// navigation pill (Back, Home and Apps: #row-back, #row-home and #row-apps, android.ts's; shown once Android runs, its
// room kept before, so the phone does not move at Start) and at its foot the legal line (LegalFoot.tsx), in both phases.
// A click on a key leaves the focus where it was, so a focused screen keeps Esc (Back) and typing.
import type { MouseEvent } from "react";
import { useAndroidUi } from "../../android-ui.ts";
import { BackIcon, GridIcon, HomeIcon } from "../icons.tsx";
import { LegalFoot } from "./LegalFoot.tsx";
import { Phone } from "./Phone.tsx";

/** Android's keys take no focus from a click (keys still reach them). */
const keepFocus = (e: MouseEvent) => e.preventDefault();

export function Stage() {
	const landing = useAndroidUi((s) => s.phase === "landing");
	return (
		<div id="android-stage" className="b-stage">
			<Phone />
			<nav className="b-nav" aria-label="Android's keys" data-landing={landing || undefined} inert={landing}>
				<button id="row-back" type="button" className="b-nav-key" title="Back (Esc on the focused screen, or a right click on it, is Back too)" aria-keyshortcuts="Escape"
					onMouseDown={keepFocus}><BackIcon size={14} stroke={1.8} />Back</button>
				<button id="row-home" type="button" className="b-nav-key" onMouseDown={keepFocus}><HomeIcon size={14} stroke={1.8} />Home</button>
				<button id="row-apps" type="button" className="b-nav-key" onMouseDown={keepFocus}><GridIcon size={14} stroke={1.8} />Apps</button>
			</nav>
			<LegalFoot />
		</div>
	);
}
