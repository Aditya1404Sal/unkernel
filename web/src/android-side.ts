// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The side column's motion on a stacked page (#side under the slim row): growSide grows it to the shown panel's height
// (or 0), then auto, and from one panel's height to the other's when they switch (Debug, the drawer, AI); scrollToRow
// brings the slim row (on the landing, the welcome card) and the panel into view. The wide page's is android.css's.

import { FLOAT_ROOM } from "./android-layout.ts";

/** The listener of a growth still under way, per element: a new growth takes its place. */
const pending = new WeakMap<HTMLElement, (e: TransitionEvent) => void>();

/**
 * Grows #side (`el`) to its shown panel's height (`open`) or to 0; `done` runs once it is there. `from`: the height to
 * start at, where the column already took the shown panel's (a switch between its panels: the one going's height).
 */
export function growSide(el: HTMLElement, open: boolean, reduced: boolean, done?: () => void, from = el.offsetHeight): void {
	const was = pending.get(el);
	if (was) el.removeEventListener("transitionend", was);
	pending.delete(el);
	const to = open ? (el.querySelector<HTMLElement>(":scope > [data-on]")?.offsetHeight ?? 0) : 0;
	if (reduced || from === to) {
		el.style.height = open ? "auto" : "0px";
		done?.();
		return;
	}
	el.style.height = `${from}px`;
	// Laid out at the start height first, so the change to the end height transitions.
	void el.offsetHeight;
	el.style.height = `${to}px`;
	const end = (e: TransitionEvent) => {
		if (e.target !== el || e.propertyName !== "height") return;
		el.removeEventListener("transitionend", end);
		pending.delete(el);
		if (open) el.style.height = "auto";
		done?.();
	};
	pending.set(el, end);
	el.addEventListener("transitionend", end);
}

/**
 * Scrolls the stacked page (`page`, #android) so the slim row (on the landing, the welcome card) is at its top, the panel
 * under it; while the AI's badge has its strip on the stage (#left's data-band), FLOAT_ROOM under the badge's float.
 */
export function scrollToRow(page: HTMLElement, reduced: boolean): void {
	const row = page.querySelector<HTMLElement>(page.dataset.phase === "landing" ? "#welcome" : ".android-cc");
	if (!row) return;
	const room = page.querySelector("#left[data-band]") ? FLOAT_ROOM : 0;
	const top = row.getBoundingClientRect().top - page.getBoundingClientRect().top + page.scrollTop - room;
	page.scrollTo({ top, behavior: reduced ? "auto" : "smooth" });
}
