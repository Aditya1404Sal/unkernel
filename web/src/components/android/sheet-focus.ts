// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// Where the focus goes when a sheet closes (About, What's new, Details): back to the control that opened it while that
// still shows, else to the rail's button (`fallback`: Settings, #settings, by default), as a panel that went with the
// click (the phone layout's sheets) took its control along, and in the phone layout to the tab bar's More; the two
// lists go back where the focus was, else only to More. And the relay guide's way back: opened from Debug's adb link
// or About's, Internet takes the focus on its back link (#net-back), which gives it back to that link. After a crossing
// (wide <-> stack) a focus the new layout does not draw goes to its twin there (crossingFocus), else to the stage.
import { useEffect, useLayoutEffect, useRef } from "react";
import { flushSync } from "react-dom";
import {
	androidUi, openRelayGuide, relayGuideBack, tabBarShown, TAB_IDS, TABBAR_IDS, TABBAR_OF_PANEL, TABBAR_OF_TAB,
	type AndroidUi, type BenchPanel, type BottomTab, type TabBarItem,
} from "../../android-ui.ts";

/** An element that is in the page and has a box (not hidden, nor in a part that does not show). */
export const shows = (el: Element | null): el is HTMLElement => el instanceof HTMLElement && el.isConnected && el.getClientRects().length > 0;
/** Where the focus goes when its opener went: the rail's button `id`, else the tab bar's More, which holds Settings. */
const fallbacks = (id: string) => [document.getElementById(id), document.getElementById(TABBAR_IDS.more)];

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
		if (was.current && !open && !document.querySelector("dialog[open]")) [opener.current, ...fallbacks(fallback)].find(shows)?.focus();
		was.current = open;
	}, [open, fallback]);
}

/**
 * A list over the page (the command list, the shortcuts list): the focus goes back where it was when it opened, the
 * phone's screen or the body included, while that still shows; else the tab bar's More (a list opened from More's
 * sheet, which went), and on a wide page nothing (a key opens a list from anywhere).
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
		if (was.current && !open && !document.querySelector("dialog[open]")) {
			const to = shows(opener.current) ? opener.current : document.getElementById(TABBAR_IDS.more);
			if (shows(to)) to.focus({ preventScroll: true });
		}
		was.current = open;
	}, [open]);
}

/** The rail's buttons, each its panel's; on a wide page a tab bar item's sheet is its rail button's panel (More: Settings). */
const RAIL_PANEL: Readonly<Record<string, Exclude<BenchPanel, "more">>> = { "rail-phones": "phones", "row-files": "files", "row-debug": "debug", "row-ai": "ai", "rail-net": "net", settings: "settings" };
const RAIL_OF: Readonly<Record<TabBarItem, string>> = { phones: "rail-phones", files: "row-files", debug: "row-debug", ai: "row-ai", more: "settings" };
/** The status bar's save and notice count and the chip's, each the other layout's. */
const TWINS: Readonly<Record<string, string>> = { "status-save": "chip-save", "chip-save": "status-save", "status-bell": "chip-bell", "chip-bell": "status-bell" };
const ITEMS = Object.keys(TABBAR_IDS) as TabBarItem[], TABS = Object.keys(TAB_IDS) as BottomTab[];

/**
 * Where the focus goes from `el` once a crossing hid it, as selectors (the first that shows takes it): its twin in the
 * other layout (a rail button and its tab bar item; a bottom tab and its sheet's item, back to the tab while its pane
 * shows; the status bar's parts and the chip's; a sheet head's tab and its bottom tab; a More row and Settings); in a
 * panel the crossing closed, the shown sheet's Close, else its item. None: the stage takes it.
 */
export function crossingFocus(el: Element, s: AndroidUi): string[] {
	const id = el.id, b = s.bench, stack = s.layout === "stack";
	if (TWINS[id]) return [`#${TWINS[id]}`];
	if (RAIL_PANEL[id]) return [`#${TABBAR_IDS[TABBAR_OF_PANEL[RAIL_PANEL[id]]]}`];
	const item = ITEMS.find((i) => TABBAR_IDS[i] === id);
	if (item) return [...(b.bottomOpen && TABBAR_OF_TAB[b.bottom] === item ? [`#${TAB_IDS[b.bottom]}`] : []), `#${RAIL_OF[item]}`];
	const tab = TABS.find((t) => TAB_IDS[t] === id);
	if (tab) return [`#${TABBAR_IDS[TABBAR_OF_TAB[tab]]}`];
	const sheetTab = el.closest(".b-sheet-tab")?.getAttribute("data-tab") as BottomTab | null | undefined;
	if (sheetTab) return [`#${TAB_IDS[sheetTab]}`];
	if (el.closest(".b-more")) return ["#settings"];
	if (!el.closest("#android-side, #android-bottom")) return [];
	const shown = tabBarShown(s);
	if (stack) return ["#android-bottom .b-sheet-close", "#android-side .b-panel[data-on] .b-panel-close", ...(shown ? [`#${TABBAR_IDS[shown]}`] : [])];
	return [...(b.bottomOpen ? [`#${TAB_IDS[b.bottom]}`] : []), "#android-side .b-panel[data-on] .b-panel-close", ...(shown ? [`#${RAIL_OF[shown]}`] : [])];
}

/** On a crossing to `layout`, a focus that no longer shows goes to its twin (crossingFocus), else to the stage. */
export function useCrossingFocus(layout: AndroidUi["layout"]): void {
	const was = useRef(layout);
	// After the commit that sets data-layout, before the browser's own focus fixup drops it to the body.
	useLayoutEffect(() => {
		if (was.current === layout) return;
		was.current = layout;
		const a = document.activeElement;
		if (!a || a === document.body || shows(a)) return;
		const to = [...crossingFocus(a, androidUi.get()), "#android-stage"].map((sel) => document.querySelector(sel)).find(shows);
		to?.focus({ preventScroll: true });
	}, [layout]);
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
