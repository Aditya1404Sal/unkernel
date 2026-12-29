// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The stage (bench.css .b-stage): the phone (#left, Phone.tsx), under it the key pill (Back, Home, Apps; its room kept
// before Start) and the legal line. A press on a key leaves the focus where it was.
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
