// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The running phone's Control Center (.android-cc, in the column's panel slot, Column.tsx), modelled on unkernel's own
// (components/ControlCenter.tsx). One tree for both layouts, which android.css lays out by #android's data-layout:
// - wide, top to bottom in a two-column grid: the brand row (BrandRow.tsx: the wordmark; Source, About, What's new), the state line (a dot in the
//   state's colour, its name, the facts in mono: stateLine), the card after a save (SaveCards.tsx), the tiles Save my
//   phone (the primary one) and Download, then Install APK, Add files, Get files, Full screen, Theme and Restart, and
//   Terminal as a tile row of its own under them
//   ("Will my app work?" under them when open), the rows Back, Home and Apps, the settings (the Phone card: CPUs, Screen and Theme; Internet's choices),
//   and the links (Will my app work?, Details, Report a problem, Advanced) with Off beside them; nothing behind a menu.
// - stack: the slim row under the phone (PhoneRow.tsx: Back, Home, Apps, Install APK, ?, Files, Terminal, Theme, Full
//   screen, Off, More);
//   More opens the rest (SettingsPopover.tsx, Save my phone and Download among it) as a popover over the row, a bottom sheet below 640 px;
//   Files (#row-files) opens the Files sheet (FilesPanel.tsx) the same way, and Terminal the line console's sheet.
// The two groups' boxes (#android-settings, #android-row) are `display: contents` on a wide page, so their buttons are
// the grid's own items, and Tab follows the grid's rows (useWideTabOrder). The row comes first, so on a stacked page Tab
// goes from More into its sheet. After the session ended (`ended`) the keys that need the machine dim.
// The root terminal: its tile (#row-term, PhoneRow.tsx) is a tile row of its own under the tiles on a wide page, where
// its panel is one of the column's overlays, with the Get files panel (Column.tsx: one overlay at a time, the Control
// Center inert under it); on a
// stacked page the tile sits in the slim row and the line console's sheet (TermSheet.tsx) comes after the panel, so Tab
// goes from the row into it. The one-sheet rule (stacked): More's popover, the Files sheet and the terminal's sheet, one
// at a time: opening one closes the others (openMore, uiFiles, showTerm; the terminal's sheet only hides; its shell
// runs on).
import { useEffect, useReducer, useRef, type RefObject } from "react";
import { readingOrder, tabStep } from "../../android-focus.ts";
import { useAndroidUi } from "../../android-ui.ts";
import { stateLine } from "../../android-view.ts";
import { ApkPanel } from "./ApkPanel.tsx";
import { BrandRow } from "./BrandRow.tsx";
import { FilesSheet } from "./FilesPanel.tsx";
import { PhoneRow } from "./PhoneRow.tsx";
import { SettingsPopover } from "./SettingsPopover.tsx";
import { TermSheet } from "./TermSheet.tsx";

export function ControlPanel() {
	const ended = useAndroidUi((s) => s.ended);
	const wide = useAndroidUi((s) => s.layout === "wide");
	const cc = useRef<HTMLDivElement>(null);
	useWideTabOrder(cc, wide);
	return (
		<div ref={cc} className="android-cc" data-ended={ended || undefined}>
			<PhoneRow />
			<SettingsPopover>
				<BrandRow aboutId="android-about" className="cc-brand" />
				<StateLine />
			</SettingsPopover>
			<ApkPanel />
			<FilesSheet />
			<TermSheet />
		</div>
	);
}

const FOCUSABLE = "a[href], button, input, select, summary, [tabindex]";

/** The panel's Tab stops in page order: shown, enabled, tabIndex 0 or more; of the radios only the checked one. */
function tabStops(cc: HTMLElement): HTMLElement[] {
	return [...cc.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.tabIndex >= 0 && !el.matches(":disabled")
		&& el.getClientRects().length > 0 && !(el instanceof HTMLInputElement && el.type === "radio" && !el.checked));
}

/** The grid item that holds `el`: el or its ancestor whose parent is the panel or a `display: contents` box. */
function gridItem(el: HTMLElement, cc: HTMLElement): HTMLElement {
	let at = el;
	while (at.parentElement && at.parentElement !== cc && getComputedStyle(at.parentElement).display !== "contents") at = at.parentElement;
	return at;
}

/**
 * While `on` (a wide page), Tab and Shift+Tab move through the panel by its grid's rows (android-focus.ts), and Tab
 * into the panel lands on the first (Shift+Tab: the last) of them; past either end the page's own order goes on.
 */
function useWideTabOrder(cc: RefObject<HTMLDivElement | null>, on: boolean) {
	useEffect(() => {
		const panel = cc.current;
		if (!on || !panel) return;
		let tab: { back: boolean; at: number } | null = null;
		const order = () => {
			const stops = tabStops(panel);
			const boxes = stops.map((el) => {
				const r = gridItem(el, panel).getBoundingClientRect();
				return { top: r.top, bottom: r.bottom, left: r.left };
			});
			return { stops, order: readingOrder(boxes) };
		};
		const onKey = (e: KeyboardEvent) => {
			if (e.key !== "Tab" || e.altKey || e.ctrlKey || e.metaKey) return;
			tab = { back: e.shiftKey, at: e.timeStamp };
			if (!panel.contains(document.activeElement)) return;
			const { stops, order: o } = order();
			const at = o.indexOf(stops.indexOf(document.activeElement as HTMLElement));
			if (at < 0) return;
			const to = tabStep(at, o.length, e.shiftKey);
			if (to === "out") {
				// The browser's Tab goes on from the panel's first or last stop in page order.
				(e.shiftKey ? stops[0] : stops.at(-1))!.focus();
				return;
			}
			e.preventDefault();
			stops[o[to]!]!.focus();
		};
		const onFocusIn = (e: FocusEvent) => {
			const from = e.relatedTarget;
			if (!tab || e.timeStamp - tab.at > 100 || (from instanceof Node && panel.contains(from))) return;
			const { stops, order: o } = order();
			const first = stops[o[tab.back ? o.length - 1 : 0]!];
			if (first && first !== e.target) first.focus();
		};
		document.addEventListener("keydown", onKey, true);
		panel.addEventListener("focusin", onFocusIn);
		return () => {
			document.removeEventListener("keydown", onKey, true);
			panel.removeEventListener("focusin", onFocusIn);
		};
	}, [cc, on]);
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
