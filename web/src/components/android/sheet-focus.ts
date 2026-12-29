// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// Where the focus goes when a sheet closes (About, What's new, Details, the relay guide): back to the control that
// opened it while that still shows, else to the rail's button (`fallback`: Settings, #settings, by default), as a
// panel that went with the click (the phone layout's sheets) took its control along.
import { useEffect, useLayoutEffect, useRef } from "react";

const shows = (el: Element | null): el is HTMLElement => el instanceof HTMLElement && el.isConnected && el.getClientRects().length > 0;

let pressed: Element | null = null;
/** The control a click opens a sheet from: Safari and Firefox on macOS do not focus a clicked button. */
export const openedBy = (el: Element): void => { pressed = el; };

/** Keeps the opener as `open` turns true, before the dialog takes the focus; one in another sheet (the relay guide going back to About) keeps the first. */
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
