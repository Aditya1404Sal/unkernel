// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// Where the focus goes when a sheet closes (About, What's new, Details): back to the control that opened it while that
// still shows, else to the rail's button (`fallback`: Settings, #settings, by default), as a panel that went with the
// click (the phone layout's sheets) took its control along; the two lists go back where the focus was, with no
// fallback (useFocusReturn). And the relay guide's way back: opened from Debug's adb link or About's, Internet takes
// the focus on its back link (#net-back), which gives it back to that link.
import { useEffect, useLayoutEffect, useRef } from "react";
import { flushSync } from "react-dom";
import { openRelayGuide, relayGuideBack } from "../../android-ui.ts";

const shows = (el: Element | null): el is HTMLElement => el instanceof HTMLElement && el.isConnected && el.getClientRects().length > 0;

let pressed: Element | null = null;
/** The control a click opens a sheet from: Safari and Firefox on macOS do not focus a clicked button. */
export const openedBy = (el: Element): void => { pressed = el; };

/** Keeps the opener as `open` turns true, before the dialog takes the focus; one in another sheet (About's relay link, going back to About) keeps the first. */
export function useFocusBack(open: boolean, fallback = "settings"): void {
	const opener = useRef<Element | null>(null);
	const was = useRef(open);
	useLayoutEffect(() => {
		if (!open || was.current) return;
		const a = pressed ?? document.activeElement;
		pressed = null;
		if (a?.closest("dialog")) return;
		opener.current = a === document.body ? null : a;
	}, [open]);
	// After the dialog's own effect (a child's), which closed it; a sheet it went back to (About) keeps the focus.
	useEffect(() => {
		if (was.current && !open && !document.querySelector("dialog[open]")) [opener.current, document.getElementById(fallback)].find(shows)?.focus();
		was.current = open;
	}, [open, fallback]);
}

/**
 * A list over the page (the command list, the shortcuts list): the focus goes back where it was when it opened, the
 * phone's screen or the body included, while that still shows; no fallback (a key opens a list from anywhere).
 */
export function useFocusReturn(open: boolean): void {
	const opener = useRef<Element | null>(null);
	const was = useRef(open);
	useLayoutEffect(() => {
		if (!open || was.current) return;
		const a = pressed ?? document.activeElement;
		pressed = null;
		opener.current = a?.closest("dialog") ? null : a;
	}, [open]);
	// After the dialog's own effect (a child's), which closed it; a dialog opened from the list keeps the focus.
	useEffect(() => {
		const a = opener.current;
		if (was.current && !open && !document.querySelector("dialog[open]") && shows(a)) a.focus({ preventScroll: true });
		was.current = open;
	}, [open]);
}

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
	pressed = el;
	flushSync(relayGuideBack);
	pressed = null;
	if (shows(el)) el.focus();
}
