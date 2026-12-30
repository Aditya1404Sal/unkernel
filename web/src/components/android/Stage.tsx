// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The stage (bench.css .b-stage): the phone (#left, Phone.tsx), under it the key pill (Back, Home, Apps, a divider,
// PowerKey.tsx; its room kept before Start) and the legal line, the notices (Notices.tsx: over its bottom right on a
// wide page; in the phone layout drawn first, in the flow; after the phone in Tab's order, so the AI's Stop comes first),
// and over the phone the drop targets while a file drag is over the page (DropTargets.tsx, out of the flow). Back, Home
// and Apps leave the focus as it was. The stage takes the focus (not by Tab) when the last notice closes where no bell
// shows.
import type { MouseEvent } from "react";
import { useAndroidUi } from "../../android-ui.ts";
import { BackIcon, GridIcon, HomeIcon } from "../icons.tsx";
import { DropTargets } from "./DropTargets.tsx";
import { LegalFoot } from "./LegalFoot.tsx";
import { Notices } from "./Notices.tsx";
import { Phone } from "./Phone.tsx";
import { PowerKey } from "./PowerKey.tsx";

/** Android's keys take no focus from a click (keys still reach them). */
const keepFocus = (e: MouseEvent) => e.preventDefault();

export function Stage() {
	const landing = useAndroidUi((s) => s.phase === "landing");
	return (
		<div id="android-stage" className="b-stage" tabIndex={-1}>
			<DropTargets />
			<Phone />
			<Notices />
			<nav className="b-nav" aria-label="Android's keys" data-landing={landing || undefined} inert={landing}>
				<button id="row-back" type="button" className="b-nav-key" title="Back (Esc on the focused screen, or a right click on it, is Back too)" aria-keyshortcuts="Escape"
					onMouseDown={keepFocus}><BackIcon size={14} stroke={1.8} />Back</button>
				<button id="row-home" type="button" className="b-nav-key" onMouseDown={keepFocus}><HomeIcon size={14} stroke={1.8} />Home</button>
				<button id="row-apps" type="button" className="b-nav-key" onMouseDown={keepFocus}><GridIcon size={14} stroke={1.8} />Apps</button>
				<i className="b-nav-div" aria-hidden="true" />
				<PowerKey />
			</nav>
			<LegalFoot />
		</div>
	);
}
