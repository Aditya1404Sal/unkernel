// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The relay guide's way back: opened from Debug's adb link or About's, Internet takes the focus on its back link
// (#net-back), which gives it back to that link.
import { flushSync } from "react-dom";
import { openRelayGuide, relayGuideBack } from "../../android-ui.ts";
import { openedBy, shows } from "./sheet-focus.ts";

let guideFrom: HTMLElement | null = null;
/** The relay guide from the link `el` (Debug's adb part, About's): Internet at Your relay's steps, the focus on its back link. */
export function openGuideFrom(el: HTMLElement): void {
	guideFrom = el;
	// Synchronous, so the closing About's own focus moves come first.
	flushSync(openRelayGuide);
	const back = document.getElementById("net-back");
	const radio = document.getElementById("relay-tile-own");
	(shows(back) ? back : radio)?.focus({ preventScroll: true });
	// Your relay's card (a local build has none: the steps) just under the back link, which stays at the panel's top.
	const body = back?.closest(".net-pane")?.parentElement;
	const top = radio?.parentElement ?? document.getElementById("relay-guide");
	if (back && body && top && shows(back)) body.scrollTop += top.getBoundingClientRect().top - back.getBoundingClientRect().bottom - 8;
	else top?.scrollIntoView({ block: "nearest" });
}
/** Internet's back link: to the part that opened the guide, the focus on its link. */
export function backFromGuide(): void {
	const el = guideFrom;
	guideFrom = null;
	// About, opened again, keeps its first opener: its own link is in its dialog.
	openedBy(el);
	flushSync(relayGuideBack);
	openedBy(null);
	if (shows(el)) el.focus();
}
